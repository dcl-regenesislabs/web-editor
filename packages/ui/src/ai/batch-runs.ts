// Runs of batch requests that need not wait on each other: placed entities created in one engine pass, and
// requests that touch only their own files and entity.
import { modelCopies, object } from '@dcl-editor/contract'
import { state } from '@scene/state'
import { entityName, nameKey } from '@scene/custom-components'
import { resolveEntityRef } from './request-format'
import { buildFromSchema, getSchema, toEngineValue, type ComponentSchema } from '@scene/schema'
import { isAllowedComponent } from '@scene/allowed-components'
import { cmd } from '../engine/cmd'
import { uiAddEntities } from '../actions/entities'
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

export type CreateRequest = Record<string, unknown> & { name: string; components: Record<string, unknown> & { Transform: Record<string, unknown> } }

// A root entity that says where it goes needs nothing from the scene first, so a run of them is one pass.
export function createsInOnePass(item: unknown): item is CreateRequest {
  return object(item) && item.type === 'createEntity' && typeof item.name === 'string' && item.name.trim() !== '' && item.name.length <= 100 &&
    (item.parent === undefined || item.parent === '0') && object(item.components) && object(item.components.Transform) &&
    object(item.components.Transform.position)
}

export function modelSlug(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function batchResources(item: unknown): { kind: string; keys: string[] } | null {
  if (!object(item)) return null
  if (item.type === 'addSound' && typeof item.name === 'string') return { kind: 'sound', keys: [item.name] }
  if (item.type === 'addIcon' && typeof item.id === 'string') return { kind: 'icon', keys: [item.id] }
  if (item.type !== 'buildModel' || item.parent !== undefined || item.script !== undefined) return null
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
export async function createInOnePass(requests: CreateRequest[], single: (request: CreateRequest) => Promise<BatchOutcome>): Promise<BatchOutcome[]> {
  const specs = await Promise.all(requests.map(async (request) => {
    const components: Record<string, unknown> = {}
    const failed: string[] = []
    for (const [name, value] of Object.entries(request.components)) {
      if (!isAllowedComponent(name) || !object(value)) {
        failed.push(`${name}: Invalid component update.`)
        continue
      }
      const engineValue = toEngineValue(value)
      components[name] = name === 'Transform' && object(engineValue)
        ? { ...NEW_TRANSFORM, ...engineValue }
        : JSON.parse(await engineJson(`new:${name}`, name, engineValue)) as unknown
    }
    return { name: request.name, components, failed }
  }))
  const ids = await uiAddEntities(specs)
  const outcomes: BatchOutcome[] = []
  for (const [i, id] of ids.entries()) {
    if (id === null) {
      outcomes.push(await single(requests[i]))
      continue
    }
    const failed = [...specs[i].failed, ...Object.keys(specs[i].components).filter((name) => state.snapshot[id]?.[name] === undefined)
      .map((name) => `${name}: The editor could not apply that component.`)]
    outcomes.push({ ok: true, result: { id, components: state.snapshot[id], ...(failed.length > 0 ? { failed } : {}) } })
  }
  return outcomes
}

// What the builds still running will add to the scene's textures, so two at once cannot both take the last ones.
export const reserved = { textures: 0, shared: new Map<string, number>() }

/** Counts a build's textures and shared material files until the returned release runs. */
export function reserveTextures(adds: number, sharedImages: string[]): () => void {
  reserved.textures += adds
  for (const uri of sharedImages) reserved.shared.set(uri, (reserved.shared.get(uri) ?? 0) + 1)
  return () => {
    reserved.textures -= adds
    for (const uri of sharedImages) {
      const left = (reserved.shared.get(uri) ?? 1) - 1
      if (left > 0) reserved.shared.set(uri, left)
      else reserved.shared.delete(uri)
    }
  }
}
