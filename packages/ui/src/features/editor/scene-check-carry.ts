// What players see of the things they carry. A Work Station, a Pickup Item and a kind's look (a "look only"
// Pickup Item) are seen only through what they draw, and carry.ts copies an item's own model and its children's
// into the hand, onto a station and onto the floor: never a model that only stands beside it.
import { entityName, nameKey } from '@scene/custom-components'
import { isRecord, type PrefabSnapshot } from '../../prefabs/format'
import { baseName } from '../../script/project-files'
import { childrenIndex, sceneScriptRows, subtreeOf, type ScriptRow } from './scene-check-model'
import { builtEntities, drawsItself, hasModel, isHidden, meshKind, sceneSpace } from './scene-check-space'
import type { SceneCheck, SceneCheckContext, SceneFinding } from './scene-checks'

export const CARRY_CHECK_IDS = {
  drawsNothing: 'carry-draws-nothing',
  standIn: 'carry-still-a-box',
  lookChildren: 'look-children-on-phones'
} as const

const STATION_SCRIPT = 'work-station.ts'
const PICKUP_SCRIPT = 'pickup-item.ts'
// a station drawn by a model on its own spot (measured: within 0.6 m across and 1.5 m up or down)
const SAME_SPOT_ACROSS = 0.6
const SAME_SPOT_UP = 1.5
const KIT_STAND_INS = [{ r: 0.55, g: 0.4, b: 0.27 }, { r: 0.96, g: 0.55, b: 0.2 }]

export type CarryRole = 'station' | 'source' | 'look'

export interface CarryTarget {
  id: string
  name: string
  role: CarryRole
  kind: string
  range: number
  /** the entity and its descendants */
  own: string[]
}

function param(row: ScriptRow, name: string): unknown {
  return row.params.find((p) => p.name === name)?.value
}

/** Every Work Station and Pickup Item the built scene holds. */
export function carryTargets(snapshot: PrefabSnapshot): CarryTarget[] {
  const built = new Set(builtEntities(snapshot))
  const rows = new Map<string, ScriptRow[]>()
  for (const row of sceneScriptRows(snapshot)) {
    if (row.entityId === undefined || !built.has(row.entityId)) continue
    rows.set(row.entityId, [...(rows.get(row.entityId) ?? []), row])
  }
  const children = childrenIndex(snapshot)
  const out: CarryTarget[] = []
  for (const [id, own] of rows) {
    const station = own.some((row) => baseName(row.path) === STATION_SCRIPT)
    const pickup = own.find((row) => baseName(row.path) === PICKUP_SCRIPT)
    if (!station && pickup === undefined) continue
    const kind = pickup === undefined ? undefined : param(pickup, 'kind')
    const supply = pickup === undefined ? undefined : param(pickup, 'supply')
    const range = pickup === undefined ? undefined : param(pickup, 'range')
    out.push({
      id,
      name: entityName(snapshot, id) ?? id,
      role: station ? 'station' : supply === 'look only' ? 'look' : 'source',
      kind: typeof kind === 'string' && kind.trim() !== '' ? kind.trim() : 'Item',
      range: typeof range === 'number' && range > 0 ? range : 2,
      own: subtreeOf(children, id, new Set())
    })
  }
  return out
}

/** A target whose model, or a model of one of its parts, is still being built. */
function stillBuilding(ctx: SceneCheckContext, target: CarryTarget): boolean {
  const building = new Set((ctx.modelBuilds?.building ?? []).map(nameKey))
  if (building.size === 0) return false
  return target.own.some((id) => building.has(id) || building.has(nameKey(entityName(ctx.snapshot, id) ?? '')))
}

const LABEL: Record<CarryRole, string> = { station: 'Work Station', source: 'Pickup Item', look: 'Look' }

function label(target: CarryTarget): string {
  return `${LABEL[target.role]} "${target.name}"`
}

// A look is hidden by design: carry.ts hides the template and shows its copies.
function seen(snapshot: PrefabSnapshot, target: CarryTarget, id: string): boolean {
  return target.role === 'look' || !isHidden(snapshot, id)
}

function names(snapshot: PrefabSnapshot, ids: string[]): string {
  return ids.slice(0, 2).map((id) => `"${entityName(snapshot, id) ?? id}"`).join(' and ')
}

export const carryDrawsNothing: SceneCheck = (ctx) => {
  const { snapshot } = ctx
  const space = sceneSpace(snapshot)
  const drawn = builtEntities(snapshot).filter((id) => drawsItself(snapshot[id]) && !isHidden(snapshot, id))
  const out: SceneFinding[] = []
  for (const target of carryTargets(snapshot)) {
    if (target.own.some((id) => drawsItself(snapshot[id]) && seen(snapshot, target, id)) || stillBuilding(ctx, target)) continue
    const at = space.position(target.id)
    const beside = drawn.filter((id) => {
      if (target.own.includes(id)) return false
      const p = space.position(id)
      return Math.hypot(p.x - at.x, p.z - at.z) <= SAME_SPOT_ACROSS && Math.abs(p.y - at.y) <= SAME_SPOT_UP
    })
    if (target.role === 'station' && beside.length > 0) continue
    const hidden = target.own.some((id) => drawsItself(snapshot[id]))
    const why = hidden ? 'everything it and its children draw is hidden' : 'neither it nor any child of it has a model or a mesh'
    const effect = target.role === 'station'
      ? 'so players see no station there'
      : target.role === 'look'
        ? `so every carried, placed or dropped "${target.kind}" is invisible`
        : `so players see nothing to pick up there, and a carried "${target.kind}" may be invisible`
    const fix = target.role === 'station'
      ? `Give "${target.name}" a model or a mesh, on itself, on a child or as a model on the same spot.`
      : `Put the model on "${target.name}" itself or on a child of it${beside.length > 0 ? `: carried copies take only the item's own look, not ${names(snapshot, beside)} beside it` : ''}.`
    out.push({
      id: CARRY_CHECK_IDS.drawsNothing,
      level: 'warning',
      title: `${label(target)} draws nothing`,
      detail: `${label(target)}: ${why}, ${effect}. ${fix}`,
      entityId: target.id
    })
  }
  return out
}

function albedo(material: unknown): { r: number; g: number; b: number } | null {
  const inner = isRecord(material) && isRecord(material.material) ? material.material : null
  const pbr = inner !== null && isRecord(inner.pbr) ? inner.pbr : null
  const color = pbr !== null && isRecord(pbr.albedoColor) ? pbr.albedoColor : null
  if (color === null) return null
  const channel = (value: unknown): number => (typeof value === 'number' ? value : 0)
  return { r: channel(color.r), g: channel(color.g), b: channel(color.b) }
}

function kitStandIn(material: unknown): boolean {
  const color = albedo(material)
  return color !== null && KIT_STAND_INS.some((kit) => Math.abs(kit.r - color.r) <= 0.02 && Math.abs(kit.g - color.g) <= 0.02 && Math.abs(kit.b - color.b) <= 0.02)
}

// Only once the assistant has ordered models: a scene built from boxes on purpose has none.
export const carryStillABox: SceneCheck = (ctx) => {
  if (ctx.modelBuilds?.started !== true) return []
  const { snapshot } = ctx
  const out: SceneFinding[] = []
  for (const target of carryTargets(snapshot)) {
    if (target.own.some((id) => hasModel(snapshot[id])) || stillBuilding(ctx, target)) continue
    const boxes = target.own.filter((id) => meshKind(snapshot[id]?.MeshRenderer) === 'box' && seen(snapshot, target, id))
    if (boxes.length === 0) continue
    const kit = boxes.some((id) => kitStandIn(snapshot[id]?.Material))
    out.push({
      id: CARRY_CHECK_IDS.standIn,
      level: 'warning',
      title: `${label(target)} is still a box`,
      detail: `${label(target)} has no model in it or its children, only a box${kit ? ' in the kit\'s stand-in colour' : ''}, ` +
        'though models were built for this scene. Order its model with build_models (into it or its visual child), unless a box is meant.',
      entityId: target.id
    })
  }
  return out
}

// carry.ts hides a look with propagateToChildren, and the phone runtime hides only the entity's own visuals.
export const lookChildrenOnPhones: SceneCheck = ({ snapshot }) => {
  const out: SceneFinding[] = []
  for (const target of carryTargets(snapshot)) {
    if (target.role !== 'look') continue
    const shown = target.own.slice(1).filter((id) => {
      const visibility = snapshot[id]?.VisibilityComponent
      return drawsItself(snapshot[id]) && !(isRecord(visibility) && visibility.visible === false)
    })
    if (shown.length === 0) continue
    out.push({
      id: CARRY_CHECK_IDS.lookChildren,
      level: 'warning',
      title: `${label(target)} shows on phones`,
      detail: `${label(target)} is hidden by the kit, but phones hide only its own model, so ${shown.length === 1 ? 'its drawn child' : `its ${shown.length} drawn children`} ` +
        `(${names(snapshot, shown)}${shown.length > 2 ? ', …' : ''}) stay on view where the template stands. Give each drawn child its own ` +
        'VisibilityComponent with visible false (the carried copies stay visible), or put the look\'s model on the template itself.',
      entityId: target.id
    })
  }
  return out
}

export const CARRY_SCENE_CHECKS: Array<[string, SceneCheck]> = [
  [CARRY_CHECK_IDS.drawsNothing, carryDrawsNothing],
  [CARRY_CHECK_IDS.standIn, carryStillABox],
  [CARRY_CHECK_IDS.lookChildren, lookChildrenOnPhones]
]
