// A recorded session replayed up to the point where a code review would start: the first clean build of a turn that
// wrote enough game source. It gives what the review would read there, so the reviewer can be measured on recordings.
import { object } from '../../../contract/src/assistant.ts'
import { cleanBuild } from './game-review.ts'
import {
  createMirror, REVIEW_FLOOR_CHARS, runtimeImports, type Mirror, type Quat, type ReviewInput, type SceneData, type SceneEntity, type SourceFile,
  type Vec3
} from './code-review.ts'

/** One tool call of the recording and the first text part of its answer, which is what the page sent. */
export interface RecordedCall { tool: string; args: Record<string, unknown>; calledMs: number; answeredMs?: number; ok: boolean; text: string }

const time = (entry: Record<string, unknown>): number => Date.parse(String(entry.timestamp))

/** The tool calls of a session.jsonl, in the order the assistant made them, with times from the session's start. */
export function recordedCalls(entries: unknown[]): RecordedCall[] {
  const records = entries.filter(object)
  const start = records.length === 0 ? 0 : time(records[0])
  const answers = new Map<string, { ok: boolean; text: string; at: number }>()
  for (const entry of records) {
    const message = entry.message
    if (!object(message) || message.role !== 'toolResult' || typeof message.toolCallId !== 'string') continue
    const parts = Array.isArray(message.content) ? message.content : []
    const first = parts.find((part) => object(part) && part.type === 'text' && typeof part.text === 'string')
    answers.set(message.toolCallId, { ok: message.isError !== true, text: object(first) && typeof first.text === 'string' ? first.text : '', at: time(entry) - start })
  }
  const calls: RecordedCall[] = []
  for (const entry of records) {
    const message = entry.message
    if (!object(message) || message.role !== 'assistant' || !Array.isArray(message.content)) continue
    for (const part of message.content) {
      if (!object(part) || part.type !== 'toolCall' || typeof part.name !== 'string' || typeof part.id !== 'string') continue
      const answer = answers.get(part.id)
      calls.push({
        tool: part.name, args: object(part.arguments) ? part.arguments : {}, calledMs: time(entry) - start,
        ...(answer === undefined ? { ok: false, text: '' } : { answeredMs: answer.at, ok: answer.ok, text: answer.text })
      })
    }
  }
  return calls
}

/** A prefab as its composite places it, root first; `parent` is an index into the list. */
export interface PrefabShape {
  entities: Array<{ name?: string; parent?: number; position?: Partial<Vec3>; rotation?: Partial<Quat>; scale?: Partial<Vec3>; components: string[]; scripts: string[] }>
}

/** What the editor's kit holds, for what the recording does not. */
export interface ReplayKit {
  prefab(slug: string): PrefabShape | undefined
  /** A script's params with their defaults, in the order it declares them. */
  params(source: string): Record<string, unknown>
  /** The kit's copy of a project file: a prefab's guide or script, or a runtime module. */
  file(path: string): string | undefined
}

const XYZ = ['x', 'y', 'z'] as const
function numbers<K extends string>(value: unknown, keys: readonly K[]): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {}
  if (!object(value)) return out
  for (const key of keys) {
    const n = value[key]
    if (typeof n === 'number') out[key] = n
  }
  return out
}

interface Placed extends SceneEntity { scriptSets: Array<{ path: string; set: Record<string, unknown> }> }

/** The scene the recorded requests built, without the page: what an outline and inspect would answer. */
function sceneBuilder(kit: ReplayKit, source: (path: string) => string | undefined) {
  const entities = new Map<string, Placed>()
  const problems: string[] = []
  let next = 512
  let settings: Pick<SceneData, 'parcels' | 'base' | 'spawnPoints'> = {}

  const resolve = (ref: unknown): string | undefined => {
    const text = typeof ref === 'number' ? String(ref) : ref
    if (typeof text !== 'string' || text === '0') return undefined
    if (entities.has(text)) return text
    const key = text.trim().toLowerCase()
    return [...entities.values()].find((entity) => entity.name?.trim().toLowerCase() === key)?.id
  }
  // as the editor names a copy: "Top", "Top 2", "Top 3"
  const unique = (name: string): string => {
    const taken = new Set([...entities.values()].map((entity) => entity.name))
    if (!taken.has(name)) return name
    let n = 2
    while (taken.has(`${name} ${n}`)) n++
    return `${name} ${n}`
  }
  const add = (id: string, entity: Omit<Placed, 'id'>): Placed => {
    const placed: Placed = { ...entity, id, ...(entity.name === undefined ? {} : { name: unique(entity.name) }) }
    entities.set(id, placed)
    next = Math.max(next, Number(id) + 1)
    return placed
  }
  const transform = (entity: Placed, value: unknown, patch: boolean): void => {
    if (!object(value)) return
    if (object(value.position)) entity.position = { ...(patch ? entity.position : {}), ...numbers(value.position, XYZ) }
    if (object(value.rotation)) entity.rotation = { ...(patch ? entity.rotation : {}), ...numbers(value.rotation, [...XYZ, 'w']) }
    if (object(value.scale)) entity.scale = { ...(patch ? entity.scale : {}), ...numbers(value.scale, XYZ) }
    if ('parent' in value) entity.parent = resolve(value.parent)
  }
  const declares = (path: string, key: string): boolean => key in kit.params(source(path) ?? '')

  function apply(request: unknown, result: unknown): void {
    if (!object(request) || typeof request.type !== 'string') return
    const answer = object(result) ? result : {}
    if (request.type === 'batch' && Array.isArray(request.requests)) {
      const results = Array.isArray(answer.results) ? answer.results : []
      request.requests.forEach((item, index) => {
        const outcome = results[index]
        if (object(outcome) && outcome.ok === true) apply(item, outcome.result)
      })
      return
    }
    if (request.type === 'sceneSettings') {
      const spawns = Array.isArray(answer.spawnPoints) ? answer.spawnPoints.filter(object) : []
      settings = {
        ...Array.isArray(answer.parcels) ? { parcels: answer.parcels.filter((parcel): parcel is string => typeof parcel === 'string') } : {},
        ...typeof answer.base === 'string' ? { base: answer.base } : {},
        spawnPoints: spawns.map((spawn) => ({
          ...typeof spawn.name === 'string' ? { name: spawn.name } : {}, position: numbers(spawn.position, XYZ),
          ...object(spawn.cameraTarget) ? { cameraTarget: numbers(spawn.cameraTarget, XYZ) } : {}
        }))
      }
      return
    }
    if (request.type === 'createEntity' && typeof answer.id === 'string' && typeof request.name === 'string') {
      if (Number(answer.id) > next) problems.push(`ids ${next}-${Number(answer.id) - 1} went to entities the recording does not show`)
      const components = object(request.components) ? request.components : {}
      const entity = add(answer.id, {
        name: request.name, parent: resolve(request.parent), components: Object.keys(components).filter((name) => name !== 'Transform'), scripts: [], scriptSets: []
      })
      transform(entity, components.Transform, false)
      return
    }
    if (request.type === 'placePrefab' && typeof request.slug === 'string') {
      const shape = kit.prefab(request.slug)
      if (shape === undefined) { problems.push(`no prefab ${request.slug} in the kit`); return }
      const ids = shape.entities.map(() => String(next++))
      shape.entities.forEach((part, index) => {
        const root = index === 0
        add(ids[index], {
          name: root && typeof request.name === 'string' ? request.name : part.name,
          parent: root ? resolve(request.parent) : part.parent === undefined ? undefined : ids[part.parent],
          position: root && object(request.position) ? numbers(request.position, XYZ) : part.position,
          rotation: part.rotation,
          scale: root && object(request.scale) ? numbers(request.scale, XYZ) : part.scale,
          components: part.components, scripts: [],
          scriptSets: part.scripts.map((path) => ({ path, set: root && object(request.params) ? { ...request.params } : {} }))
        })
      })
      return
    }
    const id = resolve(request.to ?? request.entity)
    const entity = id === undefined ? undefined : entities.get(id)
    if (entity === undefined) return
    if (request.type === 'setComponent' && typeof request.component === 'string') {
      if (request.component === 'Transform') transform(entity, 'patch' in request ? request.patch : request.value, 'patch' in request)
      else if (!entity.components.includes(request.component)) entity.components = [...entity.components, request.component]
    } else if (request.type === 'removeComponent' && typeof request.component === 'string') {
      entity.components = entity.components.filter((name) => name !== request.component)
    } else if (request.type === 'move' && object(request.by)) {
      const by = numbers(request.by, XYZ)
      const at = entity.position ?? {}
      entity.position = { x: (at.x ?? 0) + (by.x ?? 0), y: (at.y ?? 0) + (by.y ?? 0), z: (at.z ?? 0) + (by.z ?? 0) }
    } else if (request.type === 'attachScript' && typeof request.script === 'string') {
      const path = request.script
      if (!entity.scriptSets.some((script) => script.path === path)) entity.scriptSets = [...entity.scriptSets, { path, set: {} }]
    } else if (request.type === 'setParams' && object(request.params)) {
      for (const [key, value] of Object.entries(request.params)) {
        const owner = entity.scriptSets.find((script) => declares(script.path, key)) ?? entity.scriptSets.at(-1)
        if (owner !== undefined) owner.set[key] = value
      }
    } else if (request.type === 'deleteEntity') {
      const gone = [entity.id]
      for (let i = 0; i < gone.length; i++) for (const other of entities.values()) if (other.parent === gone[i]) gone.push(other.id)
      for (const each of gone) entities.delete(each)
    }
  }

  // a model a writer built lands on its target: the renderer of a stand-in gives way to it
  function model(ref: unknown): void {
    const entity = entities.get(resolve(ref) ?? '')
    if (entity === undefined) return
    entity.components = [...entity.components.filter((name) => name !== 'MeshRenderer' && name !== 'Material' && name !== 'GltfContainer'), 'GltfContainer']
  }

  /** The scene now; a script's params are its declared defaults under what the requests set. */
  function scene(): SceneData {
    return {
      ...settings,
      entities: [...entities.values()].map(({ scriptSets, ...entity }) => ({
        ...entity,
        scripts: scriptSets.map((script) => ({ path: script.path, params: { ...kit.params(source(script.path) ?? ''), ...script.set } }))
      }))
    }
  }

  return { apply, model, scene, problems }
}

const MAX_GUIDES = 6
const MAX_MODULES = 4
const EXPORTS = /^export (function|const|class|interface|type) /

/** What the reviewer would read through the page besides the copy: the guides of the prefabs the scene runs and the
 *  exports of the runtime modules the game imports, when the assistant did not read them itself. */
function fromKit(input: ReviewInput, scene: SceneData, kit: ReplayKit): ReviewInput {
  const held = new Set(input.guides.map((guide) => guide.path))
  const folders = [...new Set(scene.entities.flatMap((entity) => entity.scripts.flatMap((script) => /^custom\/([^/]+)\/scripts\//.exec(script.path)?.[1] ?? [])))]
  const guides: SourceFile[] = [...input.guides]
  const missing = [...input.missing]
  for (const [index, folder] of folders.filter((name) => !held.has(`custom/${name}/ai.md`)).entries()) {
    const path = `custom/${folder}/ai.md`
    const text = index < MAX_GUIDES ? kit.file(path) : undefined
    if (text === undefined) missing.push(`${path}: not read`)
    else guides.push({ path, text })
  }
  const noted = input.notes.join('\n')
  const modules = [...runtimeImports(input.files)].sort().filter((module) => !noted.includes(`${module}.`))
  const notes = [...input.notes]
  for (const [index, module] of modules.entries()) {
    const path = [`${module}.ts`, `${module}.tsx`].find((candidate) => kit.file(candidate) !== undefined)
    const text = index < MAX_MODULES && path !== undefined ? kit.file(path) : undefined
    if (path === undefined || text === undefined) { missing.push(`${module}: its exports were not read`); continue }
    const hits = text.split('\n').flatMap((line, at) => EXPORTS.test(line) ? [`${path}:${at + 1}: ${line.trim().slice(0, 200)}`] : [])
    notes.push(JSON.stringify({ hits, total: hits.length }))
  }
  return { ...input, guides: guides.sort((a, b) => a.path.localeCompare(b.path)), notes, missing }
}

export interface ReplayPoint {
  /** The build that starts the review, from the session's start. */
  calledMs: number
  answeredMs?: number
  /** Game source written by the turn before it. */
  written: number
  input: ReviewInput
  scene: SceneData
  /** Where the replayed scene may differ from the editor's. */
  problems: string[]
  mirror: Mirror
}

/** Replays the calls up to the first clean build of a turn that wrote `floor` characters of game source.
 *  `turnStarts` are the turns' starts from the session's start. */
export function replayToReview(calls: RecordedCall[], turnStarts: number[], kit: ReplayKit, floor = REVIEW_FLOOR_CHARS): ReplayPoint | undefined {
  const mirror = createMirror()
  const builder = sceneBuilder(kit, (path) => mirror.file(path) ?? kit.file(path))
  const starts = [...turnStarts].sort((a, b) => a - b)
  let turn = -1
  for (const call of calls) {
    while (turn + 1 < starts.length && call.calledMs >= starts[turn + 1]) {
      turn++
      mirror.begin()
    }
    mirror.saw(call.tool, call.args, call.text, call.ok ? undefined : call.text)
    if (call.tool === 'scene_request' && call.ok) {
      let result: unknown
      try { result = JSON.parse(call.text) } catch { result = undefined }
      let request = call.args.request
      if (typeof request === 'string') try { request = JSON.parse(request) } catch { request = undefined }
      builder.apply(request, result)
    }
    if (call.tool === 'build_models' && call.ok && Array.isArray(call.args.models)) {
      for (const spec of call.args.models) if (object(spec)) builder.model(spec.into)
    }
    if (call.tool !== 'build' || !call.ok || !cleanBuild(call.text) || mirror.written() < floor) continue
    const scene = builder.scene()
    return {
      calledMs: call.calledMs, ...(call.answeredMs === undefined ? {} : { answeredMs: call.answeredMs }), written: mirror.written(),
      input: fromKit(mirror.snapshot(), scene, kit), scene, problems: builder.problems, mirror
    }
  }
  return undefined
}
