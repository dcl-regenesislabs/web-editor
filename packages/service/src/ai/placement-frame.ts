import { object } from '../../../contract/src/assistant.ts'
import type { RecordedDesign } from './game-plan.ts'
import { firstOpening } from './opening.ts'

type Entry = Record<string, unknown>
const key = (name: string) => name.trim().toLowerCase()

function areaOrigin(area: unknown, design?: Pick<RecordedDesign, 'origins'>) {
  const matches = design?.origins?.filter(p => typeof area === 'string' && key(p.name) === key(area))
  if (matches?.length !== 1) throw Error('Unknown or ambiguous planned area. Use a unique area name or world coordinates.')
  return matches[0]
}

export function position(entry: Entry, design: Pick<RecordedDesign, 'origins'> | undefined) {
  if (entry.at === undefined && entry.area === undefined) return undefined
  const at = entry.at ?? [0, 0, 0]
  if (!Array.isArray(at) || at.length !== 3 || !at.every(Number.isFinite)) throw Error('at needs three finite coordinates.')
  if (entry.position !== undefined) throw Error('Choose either position or at.')
  const [x, y, z] = at as number[]
  if (entry.area === undefined) return { x, y, z }
  if (entry.parent !== undefined && entry.parent !== '0') throw Error('A child uses local coordinates. Remove area.')
  const center = areaOrigin(entry.area, design)
  return { x: center.x + x, y: center.height + y, z: center.z + z }
}

export function facing(at: unknown, face: unknown) {
  if (face === undefined) return 0
  if (!Array.isArray(at) || !Array.isArray(face) || face.length !== 2 || !face.every(Number.isFinite))
    throw Error('Use face:[x,z] with an explicit at:[x,y,z].')
  const x = at[0] - face[0], z = at[2] - face[1]
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x, z) < 1e-6) throw Error('Face a point away from the target.')
  return Math.atan2(x, z)
}

export type PlacementDesign = Pick<RecordedDesign, 'origins' | 'moments'>

export function placementYaw(entry: Entry, point: ReturnType<typeof position>, design?: PlacementDesign) {
  const { at, area, parent, face } = entry
  if (object(face) && typeof face.area === 'string') {
    if (!point || !at || (parent !== undefined && parent !== '0'))
      throw Error('Facing another area needs a root placement with at.')
    const from = areaOrigin(face.area, design)
    return facing([point.x, point.y, point.z], [from.x, from.z])
  }
  if (face === 'spawn') {
    const spawn = firstOpening(design?.moments)?.spawn
    if (!spawn || !point || !at || (parent !== undefined && parent !== '0'))
      throw Error('Facing spawn needs an opening.spawn and a root placement with at.')
    return facing([point.x, point.y, point.z], [spawn[0], spawn[2]])
  }
  if (face === 'center' && !area) throw Error('Facing center needs a named area.')
  return facing(at, face === 'center' ? [0, 0] : face)
}

export function orientation(entry: Entry, point: ReturnType<typeof position>, design?: PlacementDesign) {
  if (entry.face === undefined) return {}
  const half = placementYaw(entry, point, design) / 2
  return { rotation: { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) } }
}
