// Runs of batch requests that need not wait on each other: placed entities created in one engine pass, and
// requests that touch only their own files and entity.
import { isReservedEntity, modelCopies, modelSlug, object } from '@dcl-editor/contract'
import { isUiEntity, state } from '@scene/state'
import { entityName, nameKey, NAME_COMPONENT } from '@scene/custom-components'
import { resolveEntityRef } from './request-format'
import { buildFromSchema, getSchema, toEngineValue, type ComponentSchema } from '@scene/schema'
import { isAllowedComponent } from '@scene/allowed-components'
import { cmd } from '../engine/cmd'
import { uiAddEntities } from '../actions/entities'
import { childCounts } from './child-batches'
import { playChangeSettled } from './play-change'
import type { BatchOutcome } from './batch-answer'

const schemas = new Map<string, Promise<ComponentSchema | null>>()

function schemaOf(name: string): Promise<ComponentSchema | null> {
  const cached = getSchema(name)
  if (cached !== undefined) return Promise.resolve(cached)
  let pending = schemas.get(name)
  if (pending === undefined) {
    pending = cmd.componentSchema(name).then((reply) => JSON.parse(reply) as ComponentSchema, () => null)
    schemas.set(name, pending)
  }
  return pending
}

// the engine refuses a value missing any field, as the inspector's own writes never are
export async function engineJson(key: string, name: string, engineValue: unknown): Promise<string> {
  const schema = await schemaOf(name)
  const built = schema === null ? null : buildFromSchema(key, schema, engineValue)
  return built?.ok === true ? built.json : JSON.stringify(engineValue)
}

type CreateRequest = Record<string, unknown> & { name: string; components: Record<string, unknown> & { Transform: Record<string, unknown> } }

type Creation = { request: CreateRequest; parent: number }

function placed(item: unknown): item is CreateRequest {
  return object(item) && item.type === 'createEntity' && typeof item.name === 'string' && item.name.trim() !== '' && item.name.length <= 100 &&
    object(item.components) && object(item.components.Transform) && object(item.components.Transform.position)
}

// Resolve names only against the completed prefix of the batch. A duplicate stays on the ordinary path.
function parentLookup() {
  const snapshot = state.snapshot
  const names = new Map<string, string | null>()
  let indexed = false
  return (ref: string): number | null => {
    if (ref === '0') return 0
    let id: string | null = ref
    if (!Object.prototype.hasOwnProperty.call(snapshot, ref)) {
      const key = nameKey(ref)
      if (!key) return null
      if (!indexed) {
        for (const entity of Object.keys(snapshot)) {
          const name = nameKey(entityName(snapshot, entity) ?? '')
          if (name) names.set(name, names.has(name) ? null : entity)
        }
        indexed = true
      }
      id = names.get(key) ?? null
    }
    return id === null || isReservedEntity(id) || isUiEntity(snapshot, id) ? null : Number(id)
  }
}

export function creationRun(items: unknown[], start: number): Creation[] {
  const run: Creation[] = []
  const lookup = parentLookup()
  const pending = new Set<string>()
  for (let i = start; i < items.length; i++) {
    const request = items[i]
    if (!placed(request)) break
    const ref = request.parent === undefined ? '0' : request.parent
    if (typeof ref !== 'string') break
    if (run.length > 0 && (run[0].parent === 0) !== (ref === '0')) break
    if (ref !== '0' && (request.components.Transform.parent !== undefined || NAME_COMPONENT in request.components || pending.has(nameKey(ref)))) break
    const parent = lookup(ref)
    if (parent === null) break
    run.push({ request, parent })
    pending.add(nameKey(request.name))
  }
  return run
}

function batchResources(item: unknown): { kind: string; keys: string[] } | null {
  if (!object(item)) return null
  if (item.type === 'addSound' && typeof item.name === 'string') return { kind: 'sound', keys: [item.name] }
  if (item.type === 'addIcon' && typeof item.id === 'string') return { kind: 'icon', keys: [item.id] }
  if (item.type !== 'buildModel' || item.district !== undefined || item.parent !== undefined || item.script !== undefined) return null
  const ref = item.into ?? item.name
  const copies = modelCopies(item.also)
  if (typeof ref !== 'string' || copies === null) return null
  const id = resolveEntityRef(state.snapshot, ref)
  const name = typeof item.name === 'string' && item.name.trim() !== '' ? item.name
    : (id === null ? undefined : entityName(state.snapshot, id)) ?? ref
  const entityKey = (target: string): string => `entity:${resolveEntityRef(state.snapshot, target) ?? nameKey(target)}`
  return { kind: 'model', keys: [entityKey(ref), `source:${modelSlug(name)}`, ...copies.map((copy) => entityKey(copy.into))] }
}

export function ownRun(items: unknown[], start: number): number {
  const first = batchResources(items[start])
  if (first === null) return 0
  const taken = new Set(first.keys)
  let count = 1
  for (; start + count < items.length; count++) {
    const next = batchResources(items[start + count])
    if (next === null || next.kind !== first.kind || next.keys.some((key) => taken.has(key))) break
    for (const key of next.keys) taken.add(key)
  }
  return count
}

const NEW_TRANSFORM = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 }

/** `single` creates one the usual way: an entity this pass could not create goes through it, which says why. */
export async function createInOnePass(run: Creation[], signal: AbortSignal, single: (request: CreateRequest) => Promise<BatchOutcome>): Promise<BatchOutcome[] | null> {
  await playChangeSettled(signal)
  if (signal.aborted || !state.frozen) return null
  const specs = await Promise.all(run.map(async ({ request, parent }) => {
    const components: Record<string, unknown> = {}
    const failed: string[] = []
    for (const [name, value] of Object.entries(request.components)) {
      if (!isAllowedComponent(name) || !object(value)) {
        failed.push(`${name}: Invalid component update.`)
        continue
      }
      const engineValue = toEngineValue(value)
      components[name] = name === 'Transform' && object(engineValue)
        ? { ...NEW_TRANSFORM, parent, ...engineValue }
        : JSON.parse(await engineJson(`new:${name}`, name, engineValue)) as unknown
    }
    return { name: request.name, components, failed }
  }))
  // Schema reads can span a scene restart, a rename or a cancellation.
  await playChangeSettled(signal)
  if (signal.aborted || !state.frozen) return null
  const lookup = parentLookup()
  if (run.some(({ request, parent }) => parent !== 0 && lookup(String(request.parent)) !== parent)) return null
  const counts = run[0].parent !== 0 ? childCounts(signal) : undefined
  if (counts) {
    counts.groups++
    counts.grouped += run.length
  }
  const ids = await uiAddEntities(specs)
  const outcomes: BatchOutcome[] = []
  for (const [i, id] of ids.entries()) {
    if (id === null) {
      if (counts) counts.retry++
      outcomes.push(await single(run[i].request))
      continue
    }
    const failed = [...specs[i].failed, ...Object.keys(specs[i].components).filter((name) => state.snapshot[id]?.[name] === undefined)
      .map((name) => `${name}: The editor could not apply that component.`)]
    if (counts && !failed.length) counts.applied++
    outcomes.push({ ok: true, result: { id, components: state.snapshot[id], ...(failed.length > 0 ? { failed } : {}) } })
  }
  return outcomes
}
