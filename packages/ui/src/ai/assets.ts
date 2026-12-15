import { assistantReadable } from '@dcl-editor/contract'
import { state } from '@scene/state'
import { listLibrary, copyLibraryPrefabIntoProject } from '../prefabs/library'
import { readPrefabData } from '../prefabs/storage'
import { runtimeImportsOf, transitiveModules } from '../prefabs/vendoring'
import { runtimeMaster, runtimeMasterPath } from '../prefabs/runtime-masters'
import { inspectModel } from '../model-info'
import { avatarAnimations, animationPath, downloadAnimation, matchesAnimation } from '../avatar-animations'

const PAGE_SIZE = 30

function page<T>(entries: T[], request: Record<string, unknown>, searchable: (entry: T) => string) {
  const words = typeof request.query === 'string' ? request.query.toLowerCase().trim().split(/\s+/) : []
  const offset = typeof request.offset === 'number' && Number.isSafeInteger(request.offset) && request.offset > 0 ? request.offset : 0
  const matches = entries.filter((entry) => words.every((word) => searchable(entry).toLowerCase().includes(word)))
  const results = matches.slice(offset, offset + PAGE_SIZE)
  return { total: matches.length, offset, nextOffset: offset + results.length < matches.length ? offset + results.length : null, results }
}

// the project's files as the host holds them: the browser's copy
export interface AssetProject {
  files(): ReadonlyMap<string, Uint8Array>
  write(path: string, bytes: Uint8Array, expected: Uint8Array | null, signal: AbortSignal): Promise<void>
}

const RUNTIME_FOLDER = 'src/scripts/runtime'

// What the assistant reads before it places a prefab or copies its code: the guide, the scripts and the
// runtime modules they import, where most of a gameplay prefab's behavior lives. Those modules are written
// into the project now, as placing would, so they can be read before anything is placed.
async function reading(project: AssetProject, folder: string, signal: AbortSignal) {
  const files = project.files()
  const scripts = [...files.keys()].filter((path) => path.startsWith(`${folder}/scripts/`) && /\.tsx?$/.test(path)).sort()
  const texts = scripts.map((path) => new TextDecoder().decode(files.get(path)))
  const direct = new Set(texts.flatMap((text) => runtimeImportsOf(text).map(runtimeMasterPath)))
  // a creator's own prefab may import a module this editor does not ship; its scripts are still worth reading
  const needed = texts.flatMap((text) => { try { return transitiveModules(text, runtimeMaster) } catch { return [] } })
  for (const rel of new Set(needed)) {
    const path = `${RUNTIME_FOLDER}/${rel}`
    const master = runtimeMaster(rel)
    if (master !== null && !project.files().has(path)) await project.write(path, new TextEncoder().encode(master), null, signal)
  }
  return {
    guide: files.has(`${folder}/ai.md`) ? `${folder}/ai.md` : null,
    scripts,
    // a module this editor does not ship is not in the project: listing it would send the assistant to a missing file
    modules: [...direct].sort().map((rel) => `${RUNTIME_FOLDER}/${rel}`).filter((path) => project.files().has(path))
  }
}

export function createAssetRequests(project: AssetProject) {
  return async (request: Record<string, unknown>, signal: AbortSignal): Promise<unknown> => {
    signal.throwIfAborted()
    if (request.action === 'search_animations') {
      return page(avatarAnimations.map(({ ref, name, category, seconds, description, tags }) => ({ ref, name, category, seconds, description, tags })),
        request, entry => [entry.name, entry.description, entry.category, ...entry.tags].join(' '))
    }
    if (request.action === 'search_prefabs') {
      const library = (await listLibrary()).map((p) => ({ ref: p.ref, scope: p.scope, ...p.data }))
      const local = [...project.files()].flatMap(([path, bytes]) => {
        if (!/^custom\/[^/]+\/data\.json$/.test(path)) return []
        const data = readPrefabData(new TextDecoder().decode(bytes), path)
        return [{ ref: path.slice(0, -'/data.json'.length), scope: 'project', ...data }]
      })
      signal.throwIfAborted()
      const query = typeof request.query === 'string' ? request.query.replace(/[-_]/g, ' ') : ''
      return page([...local, ...library].map(({ ref, scope, id, name, description, tags, requiresSdk, requiredPermissions }) =>
        ({ ref, scope, id, name, description, tags, requiresSdk, requiredPermissions })), { ...request, query },
      (p) => [p.name, p.ref.replace(/^[^:/]+[:/]/, ''), p.description ?? '', ...p.tags].join(' ').replace(/[-_]/g, ' '))
    }
    if (request.action === 'inspect_model') {
      const path = request.path
      if (typeof path !== 'string' || !/\.(glb|gltf)$/i.test(path) || !assistantReadable(path.replace(/\.(glb|gltf)$/i, '.json'))) {
        throw new Error('Choose a model path from list_files.')
      }
      const bytes = project.files().get(path)
      if (bytes === undefined) throw new Error('That model is not in the project.')
      return { path, ...inspectModel(bytes) }
    }
    if (!state.frozen) throw new Error('Stop Play before importing assets.')
    if (request.action === 'import_animation') {
      const entry = avatarAnimations.find(entry => entry.ref === request.ref)
      if (entry === undefined) throw new Error('Choose an exact animation ref from search_animations.')
      const path = animationPath(entry)
      const existing = project.files().get(path)
      if (existing !== undefined && !(await matchesAnimation(existing, entry))) throw new Error(`${path} already has different content; the import will not overwrite it.`)
      const bytes = existing ?? await downloadAnimation(entry, signal)
      signal.throwIfAborted()
      if (!state.frozen) throw new Error('Stop Play before importing assets.')
      if (existing === undefined) await project.write(path, bytes, null, signal)
      return { path, reused: existing !== undefined, clips: inspectModel(bytes).animations, seconds: entry.seconds,
        requiredPermission: 'ALLOW_TO_TRIGGER_AVATAR_EMOTE',
        usage: 'Build after importing. Use triggerSceneEmote with this path for the local player; stopEmote on interruption.' }
    }
    if (request.action === 'import_prefab') {
      if (typeof request.ref !== 'string') throw new Error('Choose a prefab ref from search_prefabs.')
      if (request.ref.startsWith('custom/') && project.files().has(`${request.ref}/data.json`)) {
        return { folder: request.ref, reused: true, ...await reading(project, request.ref, signal) }
      }
      const entry = (await listLibrary()).find((p) => p.ref === request.ref)
      if (entry === undefined) throw new Error('Choose an exact prefab ref from search_prefabs.')
      signal.throwIfAborted()
      if (!state.frozen) throw new Error('Stop Play before importing assets.')
      const result = await copyLibraryPrefabIntoProject(entry.ref)
      return { ...result, ...await reading(project, result.folder, signal) }
    }
    throw new Error('Unknown asset action.')
  }
}
