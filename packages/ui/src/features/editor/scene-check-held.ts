// Whether the models players hold sit in the hand. carry.ts hangs a held model off the right hand by its origin, so
// a model whose origin is at its foot (how the model builder grounds everything) or at one end (many catalogue
// models) hangs below or beside the hand, and one built at furniture size covers the player. What the hand holds
// is a node model, an explicit item look or the endless source itself when no separate look exists.
import { entityName } from '@scene/custom-components'
import { isRecord, type PrefabSnapshot } from '../../prefabs/format'
import { baseName } from '../../script/project-files'
import type { ModelBox } from '../../scene-budget'
import { sceneScriptRows, type ScriptRow } from './scene-check-model'
import { builtEntities } from './scene-check-space'
import type { SceneCheck, SceneFinding } from './scene-checks'

export const HELD_CHECK_ID = 'held-model-off-hand'

const NODE_SCRIPT = 'resource-node.ts'
const PICKUP_SCRIPT = 'pickup-item.ts'
// how far a held model's centre may sit from its origin, and how big it may be, in metres once scaled
export const HELD_MAX_OFF_CENTRE = 0.08
export const HELD_MAX_SIZE = 0.6

export interface HeldModel {
  entityId: string
  name: string
  kind: string
  /** the model file, as a project path */
  src: string
  /** what the hand scales it by */
  scale: [number, number, number]
  via: 'node' | 'look' | 'supply'
}

function param(row: ScriptRow, name: string): unknown {
  return row.params.find((p) => p.name === name)?.value
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

// The Resource Node's own resolution (scripts/resource-node.ts fileIn): a project path, or a file in the prefab's folder.
export function nodeFile(scriptPath: string, value: string): string {
  if (value.startsWith('assets/')) return value
  return `${scriptPath.replace(/\/scripts\/[^/]+$/, '')}/${value}`
}

function scaleOf(components: Record<string, unknown> | undefined): [number, number, number] {
  const transform = components?.Transform
  const scale = isRecord(transform) && isRecord(transform.scale) ? transform.scale : null
  const axis = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? Math.abs(value) : 1)
  return scale === null ? [1, 1, 1] : [axis(scale.x), axis(scale.y), axis(scale.z)]
}

/**
 * Every model the scene's hands hold. A Resource Node's default heldModel is the prefab's own gold lump (checked
 * where it is generated), so only one set in the inspector is listed.
 */
export function heldModels(snapshot: PrefabSnapshot): HeldModel[] {
  const built = new Set(builtEntities(snapshot))
  const out: HeldModel[] = []
  for (const row of sceneScriptRows(snapshot)) {
    if (row.entityId === undefined || !built.has(row.entityId)) continue
    const script = baseName(row.path)
    const name = entityName(snapshot, row.entityId) ?? row.entityId
    if (script === NODE_SCRIPT) {
      const held = text(param(row, 'heldModel'))
      if (held === '') continue
      out.push({ entityId: row.entityId, name, kind: text(param(row, 'kind')) || 'Gold Ore', src: nodeFile(row.path, held), scale: [1, 1, 1], via: 'node' })
    } else if (script === PICKUP_SCRIPT && ['look only', 'endless'].includes(text(param(row, 'supply')))) {
      const components = snapshot[row.entityId]
      const model = components?.GltfContainer
      const src = isRecord(model) ? text(model.src) : ''
      if (src === '') continue
      const held = param(row, 'heldScale')
      const by = typeof held === 'number' && held > 0 ? held : 1
      out.push({
        entityId: row.entityId, name, kind: text(param(row, 'kind')) || 'Item', src,
        scale: scaleOf(components).map((v) => v * by) as [number, number, number],
        via: param(row, 'supply') === 'endless' ? 'supply' : 'look'
      })
    }
  }
  const looks = new Set(out.filter(row => row.via === 'look').map(row => row.kind.toLowerCase()))
  return out.filter(row => row.via !== 'supply' || !looks.has(row.kind.toLowerCase()))
}

function metres(value: number): string {
  return `${Math.round(value * 100) / 100} m`
}

/** What is wrong with a held model's box, or null when the hand holds it well. */
export function heldProblem(box: ModelBox, scale: [number, number, number]): { offCentre: number; size: number } | null {
  const centre = box.min.map((min, i) => ((min + box.max[i]) / 2) * scale[i])
  const size = Math.max(...box.min.map((min, i) => (box.max[i] - min) * scale[i]))
  const offCentre = Math.hypot(...centre)
  if (offCentre <= HELD_MAX_OFF_CENTRE && size <= HELD_MAX_SIZE) return null
  return { offCentre, size }
}

export const heldModelOffHand: SceneCheck = (ctx) => {
  const boxes = ctx.heldModelBoxes
  if (boxes === undefined) return []
  const out: SceneFinding[] = []
  for (const held of heldModels(ctx.snapshot)) {
    const box = boxes[held.src]
    if (box === undefined || box === null) continue
    const problem = heldProblem(box, held.scale)
    if (problem === null) continue
    const owner = held.via === 'node' ? `Resource Node "${held.name}"'s heldModel` : `Look "${held.name}"`
    const what: string[] = []
    if (problem.offCentre > HELD_MAX_OFF_CENTRE) what.push(`its centre is ${metres(problem.offCentre)} from its origin, so it hangs beside the hand`)
    if (problem.size > HELD_MAX_SIZE) what.push(`it is ${metres(problem.size)} across, too big for a hand`)
    out.push({
      id: HELD_CHECK_ID,
      level: 'warning',
      title: `A carried "${held.kind}" does not sit in the hand`,
      detail: `${owner} (${held.src}) is held by its origin: ${what.join(' and ')}. ` +
        (held.via === 'supply'
          ? 'Keep the fixture here. Give a separate Pickup Item the same kind, supply "look only" and a hand-sized item model.'
          : `Build it centred on its origin (not standing on it), about 0.15–0.25 m across, and point ${held.via === 'node' ? 'heldModel' : 'the look'} at that file.`),
      entityId: held.entityId
    })
  }
  return out
}
