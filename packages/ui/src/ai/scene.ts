import { readOptionalProjectFile } from '../engine/read-project-file'
import { isModelScriptPath, isReservedEntity, MAX_MODEL_COPIES, MODEL_TARGET_HAS_ATTACHMENTS, modelCopies, modelSlug, object, type ModelCopy } from '@dcl-editor/contract'
import { state, componentKey, isUiEntity, isRuntimeEntity, provenanceBaseline } from '@scene/state'
import { toEngineValue } from '@scene/schema'
import { cmd } from '../engine/cmd'
import { entityName, nameKey, NAME_COMPONENT } from '@scene/custom-components'
import { isAllowedComponent } from '@scene/allowed-components'
import { uiAddEntity, uiDeleteEntityRecursive } from '../actions/entities'
import { uiDeleteComponent, uiSetComponentValue } from '../actions/components'
import { SPAWNABLES_PATH } from '../prefabs/codegen'
import { registeredPrefabIds } from '../prefabs/registry-ids'
import { parsePrefabComposite } from '../prefabs/format'
import { prefabBodyHeightWarning } from '../prefabs/body-height'
import { regenerateSpawnables } from '../prefabs/generate'
import { createPrefabFrom } from '../actions/prefabs'
import { uiSaveOverPrefab } from '../actions/drift'
import { uiSetSpawnedOnly } from '../actions/spawned-only'
import { asAssistant, flushPendingSave } from '../core/autosave'
import { prefabStore, refreshPrefabs } from '../panels/prefab-store'
import { isCodeEntity } from '../panels/hierarchy-model'
import { authoredFromComposite } from '../panels/authored-ids'
import { prefabAssetId } from '../prefabs/provenance'
import { ensureContentMapped, importCatalogFile, loadModelCatalog, modelById, type ModelAsset } from '../assets'
import { dataLayerListFiles, dataLayerPathTick, dataLayerReadFile, dataLayerReadFileBytes, dataLayerRealm, dataLayerSaveFile, dataLayerSaveFileBytes } from '../engine/datalayer'
import { inspectModel } from '../model-info'
import { announceBuiltModel } from '../features/ai/built-models'
import { announceThumbnail, announceThumbnailUsed } from '../features/ai/built-thumbnails'
import { buildCodeModel, optimizeCodeModel, overBudget, modelBudgetWarnings, MAX_GLB_BYTES, MODEL_BUDGET, MODEL_LIMITS } from './code-model'
import { generatedModelPath } from './generated-model-path'
import { sameBytes } from './file-tools'
import { sha256Hex } from '../prefabs/hashes'
import { previewCodeModel } from './model-preview'
import { fitModelHeight } from './model-placement'
import { modelScriptExclusion } from './model-scripts'
import { previewCatalogModels } from './catalog-preview'
import { log } from '../log'
import { LIBRARY, MATERIAL_MAPS, materialFile } from '../three/materials'
import { materialBytes, soundBytes } from './library-bytes'
import { SOUND_KINDS, findSounds, isSoundKind, isSoundName, soundInfo, soundProjectPath } from '../sounds'
import { sceneBudget, sceneTextures, storedModelHeight } from '../scene-budget'
import { isFlatModel, searchModels } from './model-search'
import { ICON_DIR, iconCredit, iconCredits, iconPath, iconSvg, loadIconIndex, searchIcons, type IconIndex } from './icon-library'
import { ICON_SIZES, iconPng } from './icon-png'
import { uiResyncScene } from '../actions/assets'
import { runRequestText } from './requests'
import { batchAnswer, type BatchAnswer, type BatchOutcome } from './batch-answer'
import { createInOnePass, createsInOnePass, engineJson, ownRun, type CreateRequest } from './batch-runs'
import { playChangeSettled } from './play-change'
import { resolveEntityRef } from './request-format'
import { sceneOutline } from './roster'
import { invalidateSceneCheckCache, refreshSceneChecks } from '../features/editor/scene-check-context'
import { materialsGrowthWarning } from '../features/editor/scene-check-budget'
import { readThumbnail, saveThumbnail, THUMBNAIL_VERSION, thumbnailPath } from './thumbnail'

function entity(ref: unknown): string {
  if (typeof ref !== 'string') throw new Error('An entity id or unique name is required.')
  const id = resolveEntityRef(state.snapshot, ref)
  if (id === null || isReservedEntity(id) || isUiEntity(state.snapshot, id)) throw new Error('No editable entity matches that reference.')
  return id
}

// a patch lays its fields over the current value, object by object: {position:{y:3}} moves one axis
function merged(current: unknown, patch: unknown): unknown {
  if (!object(current) || !object(patch)) return patch
  const out: Record<string, unknown> = { ...current }
  for (const [key, value] of Object.entries(patch)) out[key] = merged(current[key], value)
  return out
}

async function confirmPrefabRegistered(id: string, folder: string): Promise<void> {
  const registered = async () => {
    const source = await dataLayerReadFile(SPAWNABLES_PATH).catch(() => undefined)
    return registeredPrefabIds(source)?.has(id) === true
  }
  if (await registered()) return
  const result = await regenerateSpawnables()
  if (result.blocked || !await registered()) {
    const reason = result.problems.join(' ') || 'The generated registry has no entry for this prefab.'
    throw new Error(`${folder} was saved but cannot spawn yet. ${reason} Reuse this prefab when retrying.`)
  }
}

async function setComponent(id: string, name: unknown, value: unknown, expected: unknown, patch = false, beforeWrite?: () => void): Promise<void> {
  if (typeof name !== 'string' || !isAllowedComponent(name) || !object(value)) throw new Error('Invalid component update.')
  const previous = state.snapshot[id]?.[name] ?? null
  // a patch needs no inspect first: it is applied to whatever the component holds now
  if (!patch && JSON.stringify(previous) !== JSON.stringify(expected)) throw new Error('This component changed. Inspect the scene and retry.')
  const key = componentKey(id, name)
  let engineValue = toEngineValue(patch ? merged(previous, value) : value)
  // Transform has no engine schema to fill from; every entity already has a whole one
  if (name === 'Transform' && object(engineValue) && object(previous)) engineValue = { ...previous, ...engineValue }
  const before = beforeWrite && JSON.stringify(previous)
  const json = await engineJson(key, name, engineValue)
  if (beforeWrite) {
    beforeWrite()
    if (JSON.stringify(state.snapshot[id]?.[name]) !== before) throw new Error('The component changed before placement.')
  }
  await uiSetComponentValue(key, id, name, json)
  if (state.editStatus.get(key) !== '✓ set') throw new Error('The editor could not apply that component.')
}

const MAX_MODEL_MATCHES = 20
const MAX_ICON_MATCHES = 40
// the whole effect list fits one answer
const MAX_SOUND_MATCHES = 100
const modelStats = (info: ReturnType<typeof inspectModel>) => ({
  triangles: info.triangles, materials: info.materials.length, textures: info.textures - info.sharedImages.length, largestTexture: info.largestImage
})
const metre = (n: number | undefined) => Math.round((n ?? 0) * 10) / 10
const sizeOf = (a: ModelAsset) => ({ x: metre(a.width), y: metre(a.height), z: metre(a.depth) })
const describe = (a: ModelAsset) => ({
  id: a.id, name: a.name, category: a.subcategory === undefined ? a.category : `${a.category}/${a.subcategory}`, size: sizeOf(a),
  triangles: a.triangles ?? null, kb: Math.round((a.fileSize ?? 0) / 1024), tags: a.tags.slice(0, 6),
  ...(a.description ? { description: a.description.slice(0, 300) } : {}),
  ...((a.animations?.length ?? 0) > 0 ? { animations: a.animations } : {}),
  ...(isFlatModel(a) ? { flat: true } : {})
})

// what the assistant may change in scene.json; the host that owns scene.json validates and applies it
export interface AssistantSceneSettings {
  permissions?: unknown
  spawnPoints?: unknown
  parcels?: unknown
  base?: unknown
  fitArea?: unknown
  thumbnailPath?: unknown
}

export type SceneSettingsEditor = (settings: AssistantSceneSettings) => Promise<unknown>

const MAX_BATCH = 200

function cutShort(ran: number, of: number, reason: unknown): string {
  const why = reason instanceof Error && reason.name !== 'AbortError' ? ` (${reason.message})` : ''
  return `Stopped after ${ran} of ${of} requests${why}: those are in the scene now, the rest never ran. Check with outline before sending the rest.`
}

export async function browserSceneRequest(request: unknown, signal: AbortSignal, settings?: SceneSettingsEditor): Promise<unknown> {
  signal.throwIfAborted()
  if (!object(request)) throw new Error('Invalid scene request.')
  if (request.type === 'batch') {
    if (!Array.isArray(request.requests) || request.requests.length === 0 || request.requests.length > MAX_BATCH) {
      throw new Error(`A batch needs 1–${MAX_BATCH} requests.`)
    }
    // one failure doesn't stop the rest: each later request may not depend on it
    if (request.requests.some((item) => object(item) && item.type === 'batch')) throw new Error('Batches do not nest.')
    const results: Array<{ type: string; outcome: BatchOutcome }> = []
    const items: unknown[] = request.requests
    const outcomeOf = async (item: unknown): Promise<BatchOutcome> => {
      try {
        return { ok: true, result: await browserSceneRequest(item, signal, settings) }
      } catch (e) {
        return { ok: false, error: signal.aborted ? 'Stopped while running; it may have applied in part.' : e instanceof Error ? e.message : String(e) }
      }
    }
    // stopped part way: the edits that ran are already in the scene, so say which, not just that it failed
    const stopped = (): BatchAnswer => ({ ...batchAnswer(results), cutShort: cutShort(results.length, items.length, signal.reason) })
    for (let i = 0; i < items.length; i++) {
      if (signal.aborted) return stopped()
      const item = items[i]
      const type = object(item) && typeof item.type === 'string' ? item.type : ''
      if (createsInOnePass(item)) {
        const run: CreateRequest[] = [item]
        for (let next = items[i + 1]; createsInOnePass(next); next = items[i + 1]) {
          run.push(next)
          i++
        }
        if (run.length > 1) {
          await playChangeSettled(signal)
          if (signal.aborted) return stopped()
          // the one pass writes to the engine itself: while the scene plays each goes the single way, which refuses it
          const outcomes = state.frozen ? await createInOnePass(run, outcomeOf) : await Promise.all(run.map(outcomeOf))
          for (const outcome of outcomes) results.push({ type, outcome })
          continue
        }
      }
      const together = ownRun(items, i)
      if (together > 0) {
        for (const outcome of await Promise.all(items.slice(i, i + together).map(outcomeOf))) results.push({ type, outcome })
        i += together - 1
        continue
      }
      results.push({ type, outcome: await outcomeOf(item) })
    }
    return batchAnswer(results)
  }
  if (request.type === 'sceneSettings') {
    if (settings === undefined) throw new Error('Scene settings cannot be changed here.')
    return settings({ permissions: request.permissions, spawnPoints: request.spawnPoints, parcels: request.parcels, base: request.base, fitArea: request.fitArea })
  }
  if (request.type === 'saveThumbnail') {
    if (settings === undefined) throw new Error('The thumbnail cannot be saved here.')
    const saved = await saveThumbnail(request, {
      files: () => dataLayerListFiles(),
      save: dataLayerSaveFileBytes,
      setThumbnail: (path) => settings({ thumbnailPath: path })
    }, signal)
    invalidateSceneCheckCache()
    announceThumbnail({ path: saved.path, version: saved.version })
    return saved
  }
  if (request.type === 'readThumbnail') return readThumbnail(await dataLayerReadFile('scene.json'), dataLayerReadFileBytes)
  if (request.type === 'useThumbnail') {
    if (settings === undefined) throw new Error('The thumbnail cannot be changed here.')
    if (typeof request.version !== 'number' || !Number.isInteger(request.version)) throw new Error('useThumbnail needs the version number.')
    const path = thumbnailPath(request.version)
    if (!THUMBNAIL_VERSION.test(path) || !(await dataLayerReadFileBytes(path).then(() => true, () => false))) {
      throw new Error(`There is no thumbnail version ${request.version}.`)
    }
    await settings({ thumbnailPath: path })
    invalidateSceneCheckCache()
    announceThumbnailUsed(path)
    return { path, version: request.version }
  }
  if (request.type === 'outline') {
    return sceneOutline(state.snapshot, {
      match: typeof request.match === 'string' ? request.match : undefined,
      offset: typeof request.offset === 'number' ? request.offset : undefined
    })
  }
  if (request.type === 'check') {
    // the editor's own scene checks, as the Scene checks card shows them
    const findings = await refreshSceneChecks()
    const baseline = provenanceBaseline()
    const authored = Object.entries(state.snapshot).filter(([id]) => !isReservedEntity(id) && !isRuntimeEntity(id, baseline))
    const models = authored.filter(([, c]) => object(c.GltfContainer) && typeof c.GltfContainer.src === 'string')
    return {
      visuals: {
        modelEntities: models.length,
        modelPaths: [...new Set(models.map(([, c]) => (c.GltfContainer as { src: string }).src))],
        primitiveEntities: authored.filter(([, c]) => c.MeshRenderer !== undefined).length
      },
      liveParcels: state.scene?.parcels ?? [],
      budget: await sceneBudget(),
      findings: findings.map((f) => ({
        level: f.level, title: f.title, detail: f.detail,
        ...(f.entityId === undefined ? {} : { entity: entityName(state.snapshot, f.entityId) ?? f.entityId })
      }))
    }
  }
  if (request.type === 'inspect') {
    // a big scene doesn't fit one answer: match narrows by name, offset pages through the rest
    const match = typeof request.match === 'string' ? request.match.toLowerCase() : ''
    const offset = typeof request.offset === 'number' && request.offset > 0 ? Math.floor(request.offset) : 0
    const entries = Object.entries(state.snapshot).filter(([id]) =>
      !isReservedEntity(id) && !isUiEntity(state.snapshot, id) && (entityName(state.snapshot, id) ?? '').toLowerCase().includes(match))
    return {
      selected: [...state.selected], editMode: state.frozen, total: entries.length, offset,
      entities: entries.slice(offset, offset + 150).map(([id, components]) => ({
        id, name: entityName(state.snapshot, id),
        components: Object.fromEntries(Object.entries(components).filter(([name]) => isAllowedComponent(name)))
      }))
    }
  }
  if (request.type === 'findSounds') {
    const query = typeof request.query === 'string' ? request.query : ''
    const kind = request.kind
    if (kind !== undefined && !isSoundKind(kind)) throw new Error(`findSounds kind is one of: ${SOUND_KINDS.join(', ')}.`)
    const sounds = findSounds(query, kind)
    if (sounds.length === 0) return { sounds, note: 'Nothing matched. Try other words, or findSounds with only a kind to list it all.' }
    return { sounds: sounds.slice(0, MAX_SOUND_MATCHES).map(({ name, kind, description, durationSeconds }) => ({ name, kind, description, durationSeconds })), total: sounds.length }
  }
  if (request.type === 'findModels') {
    if (typeof request.query !== 'string') throw new Error('findModels needs query: a few words.')
    const limit = Math.min(MAX_MODEL_MATCHES, Math.max(1, Number(request.limit ?? 8) || 8))
    const assets = await loadModelCatalog()
    const models = searchModels(assets, request.query, limit)
    let preview
    try {
      preview = await previewCatalogModels(models, signal)
    } catch (error) {
      signal.throwIfAborted()
      log.warn('catalog previews failed', error)
    }
    return { models: models.map(describe), total: assets.length, ...(preview ? { preview } : {}) }
  }
  if (request.type === 'findIcons') {
    if (typeof request.query !== 'string') throw new Error('findIcons needs query: a few words.')
    const limit = Math.min(MAX_ICON_MATCHES, Math.max(1, Number(request.limit ?? 12) || 12))
    const index = await loadIconIndex()
    const set = typeof request.set === 'string' ? request.set : undefined
    if (set !== undefined && index.sets[set] === undefined) throw new Error(`findIcons set is one of: ${Object.keys(index.sets).join(', ')}.`)
    return { icons: searchIcons(index, request.query, limit, set), total: index.icons.length }
  }
  await needEditMode(signal)
  return asAssistant(() => editScene(request, signal, settings))
}

// Edits made while it runs would be the running instance's only, gone on Stop. The calls of one message are not
// sure to run in the order written, so a stop sent beside the edit may not have run yet: the refusal says so.
async function needEditMode(signal: AbortSignal): Promise<void> {
  await playChangeSettled(signal)
  signal.throwIfAborted()
  if (!state.frozen) {
    throw new Error('The scene is playing. Run playtest stop in a message of its own, wait for its answer, then make this change again: ' +
      'a stop sent in the same message as the change can run after it.')
  }
}

async function editScene(request: Record<string, unknown>, signal: AbortSignal, settings?: SceneSettingsEditor): Promise<unknown> {
  if (request.type === 'addIcon') {
    if (typeof request.id !== 'string') throw new Error('addIcon needs id, as findIcons answered it.')
    const size = ICON_SIZES.find((s) => s === (request.size ?? 128))
    if (size === undefined) throw new Error(`addIcon size is one of: ${ICON_SIZES.join(', ')}.`)
    const index = await loadIconIndex()
    const { svg, entry } = await iconSvg(index, request.id)
    const path = iconPath(request.id)
    signal.throwIfAborted()
    if (!(await dataLayerListFiles()).includes(path)) await dataLayerSaveFileBytes(path, await iconPng(svg, size))
    // a saved icon is credited even when the batch stops: game-icons' licence asks for it
    await creditIcon(index, path)
    signal.throwIfAborted()
    const mapped = await ensureContentMapped(path)
    const credit = iconCredit(index, entry)
    return {
      path, size, credits: ICON_CREDITS, ...(credit === undefined ? {} : { credit }),
      ...(mapped ? {} : { mapped, note: 'The file is saved; the running scene shows it after the next build.' })
    }
  }
  if (request.type === 'addSound') {
    if (!isSoundName(request.name)) throw new Error('addSound needs the name of a library sound. findSounds lists them.')
    const path = soundProjectPath(request.name)
    if (!(await dataLayerListFiles()).includes(path)) await dataLayerSaveFileBytes(path, await soundBytes(request.name))
    const mapped = await ensureContentMapped(path)
    const { durationSeconds, loop } = soundInfo(request.name)
    return { path, durationSeconds, loop, ...(mapped ? {} : { mapped, note: 'The file is saved; the running scene plays it after the next build.' }) }
  }
  if (request.type === 'placeModel') {
    checkModelTarget(request)
    if (typeof request.id !== 'string') throw new Error('placeModel needs the id of a findModels result.')
    if (request.height !== undefined && request.scale !== undefined) throw new Error('Choose height or scale, not both.')
    await loadModelCatalog()
    const asset = modelById(request.id)
    if (asset === undefined) throw new Error('No catalog model has that id. Use findModels.')
    const rel = await importCatalogFile(asset)
    const info = await dataLayerReadFileBytes(rel).then(inspectModel).catch((error: unknown) => {
      log.warn('catalog model inspection failed', rel, error)
      return null
    })
    const previous = request.into === undefined ? undefined : state.snapshot[entity(request.into)]?.Transform
    const pose = request.height === undefined ? {} : fitModelHeight(info?.bounds ?? null, request.height,
      request.position ?? (object(previous) ? previous.position : undefined), request.rotation ?? (object(previous) ? previous.rotation : undefined))
    const placed = await placeGltf({ ...request, ...pose }, rel, asset.name, signal, settings)
    const cost = await catalogTextureCost(info)
    return { ...placed, size: info?.bounds?.size ?? sizeOf(asset), bounds: info?.bounds ?? null, ...cost }
  }
  if (request.type === 'optimizeModel') return optimizePlacedModel(request, signal)
  if (request.type === 'buildModel') return buildModel(request, signal, settings)
  if (request.type === 'createEntity') {
    if (typeof request.name !== 'string' || !request.name.trim() || request.name.length > 100) throw new Error('Choose an entity name of 1–100 characters.')
    const parent = request.parent === undefined || request.parent === '0' ? 0 : Number(entity(request.parent))
    const before = new Set(Object.keys(state.snapshot))
    if (request.components !== undefined && !object(request.components)) throw new Error('components must map component names to values.')
    await uiAddEntity(request.name, parent)
    const id = state.activeEntity
    if (id === null || before.has(id)) throw new Error('The entity could not be created.')
    const failed: string[] = []
    for (const [name, value] of Object.entries(request.components ?? {})) {
      try {
        await setComponent(id, name, value, state.snapshot[id]?.[name] ?? null)
      } catch (e) {
        failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    return { id, components: state.snapshot[id], ...(failed.length > 0 ? { failed } : {}) }
  }
  if (request.type === 'move') {
    // a relative move needs no lookup: "raise it a metre" is one request
    const id = entity(request.to)
    const by = request.by
    if (!object(by) || !['x', 'y', 'z'].some((k) => typeof by[k] === 'number')) throw new Error('move needs by: {x, y, z} in metres.')
    const current = state.snapshot[id]?.Transform
    const position = object(current) && object(current.position) ? current.position : { x: 0, y: 0, z: 0 }
    const next = Object.fromEntries((['x', 'y', 'z'] as const).map((k) => [k, Number(position[k] ?? 0) + (typeof by[k] === 'number' ? by[k] : 0)]))
    await setComponent(id, 'Transform', { position: next }, null, true)
    return { id, position: next }
  }
  if (request.type === 'setComponent') {
    const id = entity(request.to)
    if ('patch' in request) await setComponent(id, request.component, request.patch, null, true)
    else {
      if (!('expected' in request)) throw new Error('Invalid component update.')
      await setComponent(id, request.component, request.value, request.expected)
    }
    return { id, component: request.component, value: state.snapshot[id]?.[String(request.component)] }
  }
  if (request.type === 'removeComponent') {
    const id = entity(request.to)
    const name = request.component
    // isAllowedComponent admits Transform and the name, which every entity must keep
    if (typeof name !== 'string' || !isAllowedComponent(name) || name === 'Transform' || name === NAME_COMPONENT) throw new Error('That component cannot be removed.')
    if (state.snapshot[id]?.[name] === undefined) return { id, component: name, removed: false }
    uiDeleteComponent(id, name)
    return { id, component: name, components: state.snapshot[id] }
  }
  // the other edits name their target `to`; taking it too saves a failed call
  if (request.type === 'deleteEntity') return deleteEntity(request.entity ?? request.to)
  if (request.type === 'createPrefab') {
    const id = entity(request.from)
    const spawnedOnly = request.spawnedOnly !== false
    const assetId = prefabAssetId(state.snapshot[id])
    const items = assetId === null ? [] : await refreshPrefabs()
    // a refresh that bailed answers [] or stale items; a second prefab would orphan the first
    const existing = [...items, ...prefabStore.items].find((item) => item.data.id === assetId)
    const name = typeof request.name === 'string' && request.name.trim() ? request.name.trim() : entityName(state.snapshot, id) ?? 'Prefab'
    if (name.length > 100) throw new Error('Choose a prefab name of 1–100 characters.')
    // the assistant's prefabs serve this scene; the creator's library is theirs to fill
    const refresh = request.refresh === true
    if (refresh && existing === undefined) throw new Error('Refresh needs an existing project prefab. Use createPrefab without refresh for a new source.')
    const updated = refresh && existing ? await uiSaveOverPrefab(existing.folder, id, { validate: true }) : undefined
    if (updated && !updated.ok) throw new Error(updated.error ?? 'The prefab could not be refreshed.')
    const made = existing !== undefined
      ? { id: existing.data.id, folder: existing.folder, name: existing.data.name, warnings: updated?.warnings ?? [] }
      : await createPrefabFrom([id], name, { spawnedOnly, library: false, validateScripts: true })
    // also walks a folder's members, and undoes an earlier mark when asked to stay in the game
    await uiSetSpawnedOnly(id, spawnedOnly)
    // the spawn registry is regenerated on save; a build later this turn must see it
    const saved = await flushPendingSave()
    if (!saved.ok) throw new Error(`${made.folder} exists, but saving the scene failed. Retry with the same source entity.`)
    await confirmPrefabRegistered(made.id, made.folder)
    const warnings = [...made.warnings]
    if (existing === undefined || updated) {
      try {
        const file = made.folder + '/composite.json'
        const composite = parsePrefabComposite(await dataLayerReadFile(file), file)
        const size = await prefabBodyHeightWarning(made.folder, composite, storedModelHeight)
        if (size) warnings.push(size)
      } catch (error) {
        log.debug('Prefab body dimensions unavailable', made.folder, error)
      }
    }
    if (hasPlacementScale(state.snapshot[id]?.Transform)) {
      warnings.push('The root scale applies to this scene instance. To size spawned copies, use a unit-scale root and put the model, its Animator and the intended scale on a visual child, then capture the root again.')
    }
    return { entity: id, prefab: made.id, folder: made.folder, name: made.name, ...(updated ? { refreshed: true } : existing ? { reused: true } : {}), ...(warnings.length > 0 ? { warnings } : {}) }
  }
  if (!['attachScript', 'setParams', 'placePrefab'].includes(String(request.type))) throw new Error('Unsupported scene request.')
  if (request.type !== 'placePrefab') entity(request.to)
  return runRequestText(JSON.stringify({ version: 1, requests: [request] }), state.activeEntity)
}

// The entity and everything under it, parents first: what the Delete key takes.
function subtree(id: string): string[] {
  const out = [id]
  for (let i = 0; i < out.length; i++) {
    for (const [child, components] of Object.entries(state.snapshot)) {
      if (object(components.Transform) && String(components.Transform.parent) === out[i]) out.push(child)
    }
  }
  return out
}

// The Delete key's path, so it is one undo step and autosaves like a hand delete, children included.
async function deleteEntity(ref: unknown): Promise<unknown> {
  const id = entity(ref)
  const name = entityName(state.snapshot, id) ?? null
  // a name shared by two entities would delete whichever came first
  if (state.snapshot[String(ref)] === undefined) {
    const same = Object.keys(state.snapshot).filter((other) => nameKey(entityName(state.snapshot, other) ?? '') === nameKey(String(ref)))
    if (same.length > 1) throw new Error(`${same.length} entities are called "${String(ref)}" (ids ${same.join(', ')}): delete one by its id.`)
  }
  // the hierarchy refuses these too: the code makes them again on every run
  if (isCodeEntity(state.snapshot, id, provenanceBaseline(), authoredFromComposite())) {
    throw new Error(`"${name ?? id}" is made by the scene's code on every run, so deleting it here would not stick. Change the code that creates it.`)
  }
  const deleted = subtree(id).map((each) => ({ id: each, name: entityName(state.snapshot, each) ?? null }))
  await uiDeleteEntityRecursive(id)
  if (state.snapshot[id] !== undefined) throw new Error(`"${name ?? id}" could not be deleted.`)
  return { id, name, deleted }
}

async function catalogTextureCost(info: ReturnType<typeof inspectModel> | null): Promise<Record<string, unknown>> {
  if (info === null) {
    return { warning: 'Its textures could not be counted; run check to see the scene budget.' }
  }
  const scene = await sceneTextures()
  const left = scene.limit - scene.used
  return {
    textures: info.textures, materials: info.materials.length, triangles: info.triangles, kb: Math.round(info.bytes / 1024), sceneTexturesLeft: left,
    ...(left < 0 ? { warning: `The scene now uses ${scene.used} of its ${scene.limit} textures. Check performance on the target devices.` } : {})
  }
}

function modelCollisions(value: unknown): Record<string, number> {
  if (value === undefined) return {}
  if (value !== 'none' && value !== 'model') throw new Error('collisions is none (visual only) or model (the model meshes).')
  return { visibleMeshesCollisionMask: value === 'none' ? 0 : 3, invisibleMeshesCollisionMask: value === 'none' ? 0 : 3 }
}

async function optimizePlacedModel(request: Record<string, unknown>, signal: AbortSignal) {
  const { source, triangles } = request
  const master = typeof source === 'string' ? generatedModelPath(source) : null
  if (!master || master.optimized) throw new Error('optimizeModel needs the original generated master GLB path returned by buildModel.')
  if (typeof triangles !== 'number' || !Number.isSafeInteger(triangles) || triangles < 1) throw new Error('triangles must be a positive integer.')
  const sourcePath = master.source
  const id = entity(request.into)
  const realm = dataLayerRealm()
  const tick = dataLayerPathTick(sourcePath)
  function assertCurrent(): void {
    signal.throwIfAborted()
    if (realm !== dataLayerRealm() || !state.frozen) throw new Error('The project or edit mode changed during optimization.')
    const gltf = state.snapshot[id]?.GltfContainer
    if (!object(gltf) || gltf.src !== sourcePath || dataLayerPathTick(sourcePath) !== tick) {
      throw new Error('The target or source model changed. Inspect the entity before retrying.')
    }
  }
  assertCurrent()
  const bytes = await dataLayerReadFileBytes(sourcePath)
  if (bytes.length > MAX_GLB_BYTES || bytes.length < 20 || new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true) !== 0x46546c67) {
    throw new Error('The source must be a generated GLB under 20 MB.')
  }
  if (!(await sha256Hex(bytes)).startsWith(master.hash)) throw new Error('The saved source contents changed after buildModel.')
  const original = inspectModel(bytes)
  const allowed = new Set(LIBRARY.flatMap((material) => MATERIAL_MAPS.map((map) => materialFile(material, map))))
  if (original.externalResources.some((uri) => !allowed.has(uri) || !original.sharedImages.includes(uri))) {
    throw new Error('The model refers to files outside the shared materials.')
  }
  const sourceStats = modelStats(original)
  const sourceKb = Math.round(bytes.length / 1024)
  const result = { id, sourceModel: sourcePath, sourceStats, sourceKb }
  const unchanged = (reason: string, optimizeMs: number) => ({
    ...result, model: sourcePath, stats: sourceStats, kb: sourceKb, clips: original.animations, clipDetails: original.clipDetails, unchanged: true, reason, optimizeMs, previewMs: 0
  })
  assertCurrent()
  if (sourceStats.triangles <= triangles) return unchanged('The source already meets the triangle target.', 0)
  const start = performance.now()
  const reduced = await optimizeCodeModel(bytes, triangles / sourceStats.triangles, signal)
  const optimizeMs = Math.round(performance.now() - start)
  assertCurrent()
  const info = inspectModel(reduced)
  const stats = modelStats(info)
  if (stats.triangles >= sourceStats.triangles) return unchanged('The optimizer could not remove triangles within its fidelity limits.', optimizeMs)
  if (stats.triangles === 0 || info.externalResources.some((uri) => !original.externalResources.includes(uri))) throw new Error('Invalid optimized model.')
  const model = sourcePath.replace(/\.glb$/, `-optimized-${await sha256Hex(reduced)}.glb`)
  const warnings: string[] = []
  if (stats.triangles > triangles) warnings.push(`Retained ${stats.triangles} triangles to preserve detail (target ${triangles}).`)
  let preview
  assertCurrent()
  const previewStarted = performance.now()
  try {
    preview = await previewCodeModel(reduced, info.sharedImages, signal)
  } catch (error) {
    assertCurrent()
    log.warn('optimized model preview failed', error)
    warnings.push('The studio preview failed.')
  }
  const previewMs = Math.round(performance.now() - previewStarted)
  assertCurrent()
  const existing = await readOptionalProjectFile(model)
  assertCurrent()
  if (!existing) await dataLayerSaveFileBytes(model, reduced, assertCurrent)
  else if (!sameBytes(existing, reduced)) throw new Error('The saved optimized file has different contents.')
  assertCurrent()
  const saved = dataLayerPathTick(model)
  if (!await ensureContentMapped(model)) warnings.push('The saved file will appear after the next scene build.')
  await needEditMode(signal)
  assertCurrent()
  await setComponent(id, 'GltfContainer', { src: model }, null, true, () => {
    assertCurrent()
    if (dataLayerPathTick(model) !== saved) throw new Error('The optimized file changed before placement.')
  })
  // the model's also targets show the master too: they take the lighter file with it
  const moved: string[] = []
  for (const copy of Array.isArray(request.also) ? request.also : []) {
    const gltf = typeof copy === 'string' && copy !== id ? state.snapshot[copy]?.GltfContainer : undefined
    if (typeof copy !== 'string' || !object(gltf) || gltf.src !== sourcePath) continue
    await setComponent(copy, 'GltfContainer', { src: model }, null, true)
    moved.push(copy)
  }
  if (dataLayerRealm() === realm) {
    void uiResyncScene()
    announceBuiltModel({ name: `${entityName(state.snapshot, id) ?? master.slug} (optimized)`, path: model, triangles: stats.triangles })
  }
  return { ...result, ...(moved.length > 0 ? { also: moved } : {}), model, stats, kb: Math.round(reduced.length / 1024), clips: info.animations, clipDetails: info.clipDetails, optimizeMs, previewMs, preview, ...(warnings.length ? { warnings } : {}) }
}

function hasPlacementScale(transform: unknown): boolean {
  const scale = object(transform) && object(transform.scale) ? transform.scale : {}
  return ['x', 'y', 'z'].some((axis) => scale[axis] !== undefined && scale[axis] !== 1)
}

function checkModelTarget(request: Record<string, unknown>): void {
  modelCollisions(request.collisions)
  if (request.into === undefined || object(request.scale) || request.height !== undefined) return
  const id = entity(request.into)
  const components = state.snapshot[id]
  if (!object(components?.MeshRenderer) || object(components.GltfContainer) && components.GltfContainer.src) return
  if (!hasPlacementScale(components.Transform)) return
  if (Object.values(state.snapshot).some((child) => object(child.Transform) && String(child.Transform.parent) === id)) {
    throw new Error(`${MODEL_TARGET_HAS_ATTACHMENTS} Put the model on a separate empty visual entity so its scale reset cannot move gameplay attachments, or supply an explicit scale after checking those attachments.`)
  }
}

// The other entities on the file an earlier build of this model put on `into`: its copies, which follow a rebuild.
// Those with into's collisions then follow a change of them too.
function earlierCopies(into: string | undefined, slug: string, rel: string, collisions: unknown): Array<{ id: string; sameCollisions: boolean }> {
  const previous = into === undefined ? undefined : state.snapshot[into]?.GltfContainer
  if (!object(previous) || typeof previous.src !== 'string' || !new RegExp(`^models/${slug}-[0-9a-f]{8}\\.glb$`).test(previous.src)) return []
  const masks = (gltf: Record<string, unknown>): string => `${gltf.visibleMeshesCollisionMask}/${gltf.invisibleMeshesCollisionMask}`
  const baseline = provenanceBaseline()
  const copies = Object.entries(state.snapshot).flatMap(([id, { GltfContainer: gltf }]) => id !== into && !isReservedEntity(id) &&
    !isRuntimeEntity(id, baseline) && object(gltf) && gltf.src === previous.src ? [{ id, sameCollisions: masks(gltf) === masks(previous) }] : [])
  // the same file again changes only the collisions of the copies that share into's
  return previous.src !== rel ? copies : copies.filter((copy) => copy.sameCollisions && collisions !== undefined)
}

// The entities the model builds in flight will place their files on. The service tells targets apart only by the text
// it was given, so a name and an id of one entity reach here as two: a second build that would place a different
// file on one of them at the same time is refused here instead.
const modelTargetsInFlight = new Set<string>()
const MODEL_TARGET_IN_FLIGHT = 'Another model build in flight places its file on this entity.'

// A model's `also` targets, each placed as `into` was, then its earlier copies. `into` has brought the file in already,
// so unlike placeGltf they do not resync the scene.
async function placeCopies(copies: ModelCopy[], earlier: Array<{ id: string; sameCollisions: boolean }>, into: string | undefined,
  rel: string, collisions: unknown, held: ReadonlySet<string>): Promise<Array<Record<string, unknown>>> {
  const done = new Set<string>(into === undefined ? [] : [into])
  // a copy that cannot take the model is answered, not thrown: a throw would fail the build and `into` with it
  const place = async (ref: string, label: string, own: unknown): Promise<Record<string, unknown>> => {
    try {
      checkModelTarget({ into: ref, collisions: own })
      const id = entity(ref)
      if (done.has(id)) throw new Error('It is already a target of this model.')
      if (modelTargetsInFlight.has(id) && !held.has(id)) throw new Error(MODEL_TARGET_IN_FLIGHT)
      done.add(id)
      await placeOn(id, rel, modelCollisions(own), {})
      return { into: label, id }
    } catch (error) {
      return { into: label, refused: error instanceof Error ? error.message : String(error) }
    }
  }
  const answer: Array<Record<string, unknown>> = []
  for (const copy of copies) answer.push(await place(copy.into, copy.into, copy.collisions ?? collisions))
  for (const { id, sameCollisions } of earlier) {
    if (!done.has(id)) answer.push(await place(id, entityName(state.snapshot, id) ?? id, sameCollisions ? collisions : undefined))
  }
  return answer
}

// Turns an entity into the model in place: a primitive loses its mesh, material, collider and size; a model keeps its masks
// unless `collision` sets them.
async function placeOn(id: string, rel: string, collision: Record<string, number>, pose: Record<string, unknown>): Promise<void> {
  const previous = state.snapshot[id]?.GltfContainer
  const replacingModel = object(previous) && typeof previous.src === 'string' && previous.src !== ''
  const replacingPrimitive = !replacingModel && object(state.snapshot[id]?.MeshRenderer)
  await setComponent(id, 'GltfContainer', replacingModel ? { src: rel, ...collision } : { src: rel, visibleMeshesCollisionMask: 3, ...collision }, null, true)
  if (replacingPrimitive) {
    for (const name of ['MeshRenderer', 'Material', 'MeshCollider']) if (state.snapshot[id]?.[name] !== undefined) uiDeleteComponent(id, name)
    // Empty model slots can compensate for a scaled parent; only primitive dimensions are normalized.
    await setComponent(id, 'Transform', { scale: { x: 1, y: 1, z: 1 }, ...pose }, null, true)
  } else if (Object.keys(pose).length > 0) {
    await setComponent(id, 'Transform', pose, null, true)
  }
}

// Runs a model script in the worker, saves the model, its script and shared materials, and places it.
export async function buildModel(request: Record<string, unknown>, signal: AbortSignal, settings?: SceneSettingsEditor, withPreview = true): Promise<Record<string, unknown>> {
  checkModelTarget(request)
  const copies = modelCopies(request.also)
  if (copies === null) throw new Error(`also lists up to ${MAX_MODEL_COPIES} other targets of the model: names or ids, or {into, collisions}.`)
  const target = request.into === undefined ? undefined : entity(request.into)
  if (target !== undefined && modelTargetsInFlight.has(target)) throw new Error(`${MODEL_TARGET_IN_FLIGHT} Wait for it to finish, then build again.`)
  // a copy another build holds is refused when it is placed, like any copy that cannot take the model
  const held = new Set([target, ...copies.map((copy) => resolveEntityRef(state.snapshot, copy.into))]
    .filter((id): id is string => typeof id === 'string' && !modelTargetsInFlight.has(id)))
  for (const id of held) modelTargetsInFlight.add(id)
  try {
    return await buildHeldModel(request, copies, held, signal, settings, withPreview)
  } finally {
    for (const id of held) modelTargetsInFlight.delete(id)
  }
}

async function buildHeldModel(request: Record<string, unknown>, copies: ModelCopy[], held: ReadonlySet<string>, signal: AbortSignal,
  settings: SceneSettingsEditor | undefined, withPreview: boolean): Promise<Record<string, unknown>> {
  // building into a stand-in may leave out the name: the stand-in's own name is the model's
  const name = typeof request.name === 'string' && request.name.trim() !== '' ? request.name
    : request.into === undefined ? '' : entityName(state.snapshot, entity(request.into)) ?? String(request.into)
  const slug = modelSlug(name)
  if (slug === '' || slug.length > 60) throw new Error('buildModel needs name (or into): 1–60 letters or digits.')
  let scriptPath = `models/src/${slug}.js`
  let code = request.code
  if (request.script !== undefined) {
    if (code !== undefined) throw new Error('Give code or script, not both.')
    if (!isModelScriptPath(request.script)) throw new Error('script must be a saved model script: models/src/<name>.js.')
    scriptPath = request.script
    code = new TextDecoder('utf-8', { fatal: true }).decode(await dataLayerReadFileBytes(scriptPath))
  }
  if (typeof code !== 'string' || code.length > 60_000) throw new Error('buildModel needs code or a saved script under 60,000 characters.')
  const buildStarted = performance.now()
  const { bytes, library, warnings, notes } = await buildCodeModel(code, name, signal)
  const modelBuildMs = Math.round(performance.now() - buildStarted)
  // counted from the exported file: the script ran in the worker, so nothing it reports is trusted
  const info = inspectModel(bytes)
  // the only files a built model may point at are the shared materials written beside it
  const allowed = new Map(library.flatMap((name) => MATERIAL_MAPS.map((map) => [materialFile(name, map), { name, map }] as const)))
  const outside = info.sharedImages.filter((uri) => !allowed.has(uri))
  if (info.externalResources.some((uri) => !info.sharedImages.includes(uri)) || outside.length > 0) throw new Error('The model refers to files outside the shared materials.')
  const stats = modelStats(info)
  const over = overBudget(stats, info.textureProblems)
  if (over.length > 0) throw new Error(`The model exceeds the authoring limits (${over.join(', ')}); simplify it and build again.`)
  warnings.push(...modelBudgetWarnings(stats))
  // a rebuild gets a new path, so the engine loads it instead of a cached copy
  const rel = `models/${slug}-${(await sha256Hex(bytes)).slice(0, 8)}.glb`
  await ignoreModelScripts()
  if (request.script === undefined) await dataLayerSaveFileBytes(scriptPath, new TextEncoder().encode(code))
  // the shared material files first, so the model never loads without them
  for (const uri of info.sharedImages) {
    const { name, map } = allowed.get(uri)!
    const file = `models/${uri}`
    if (!(await dataLayerReadFileBytes(file).then(() => true, () => false))) await dataLayerSaveFileBytes(file, await materialBytes(name, map))
    await ensureContentMapped(file)
  }
  await dataLayerSaveFileBytes(rel, bytes)
  await ensureContentMapped(rel)
  const into = request.into === undefined ? undefined : entity(request.into)
  const earlier = earlierCopies(into, slug, rel, request.collisions)
  // the old build stays: undo can still point the entity back at it, and Assets can delete it
  const before = await sceneBudget()
  const placed = await placeGltf({ ...request, name: request.into === undefined ? name : undefined }, rel, name, signal, settings)
  const also = await placeCopies(copies, earlier, typeof placed.id === 'string' ? placed.id : undefined, rel, request.collisions, held)
  announceBuiltModel({ name, path: rel, triangles: stats.triangles })
  let preview
  const previewStarted = performance.now()
  try {
    // the picture is for the assistant's review; a creator's click sees the model in the scene
    if (withPreview) preview = await previewCodeModel(bytes, info.sharedImages, signal)
  } catch (error) {
    signal.throwIfAborted()
    log.warn('built model preview failed', error)
    warnings.push('The model was saved, but its studio preview failed; do not rebuild just to get a preview.')
  }
  const previewMs = Math.round(performance.now() - previewStarted)
  const scene = await sceneBudget()
  if (scene.used.textures > scene.limits.textures && scene.used.textures > before.used.textures) {
    warnings.push(`The scene now uses ${scene.used.textures} textures (recommended ${scene.limits.textures}). ` +
      'Check desktop and mobile performance. Reuse shared materials or use relief:false and finish:false on distant surfaces if needed.')
  }
  const overMaterials = materialsGrowthWarning(before, scene)
  if (overMaterials !== null) warnings.push(overMaterials)
  return { ...placed, ...(also.length > 0 ? { also } : {}), script: scriptPath, stats, clips: info.animations, clipDetails: info.clipDetails, materials: library, modelBuildMs, previewMs, preview, ...(notes.length > 0 ? { notes } : {}), ...(warnings.length > 0 ? { warnings } : {}), budget: MODEL_BUDGET, limits: MODEL_LIMITS, kb: Math.round(bytes.length / 1024), scene }
}

// Puts a model file on a new entity, or turns the `into` stand-in into it in place.
async function placeGltf(request: Record<string, unknown>, rel: string, fallbackName: string, signal: AbortSignal, settings?: SceneSettingsEditor): Promise<Record<string, unknown>> {
  checkModelTarget(request)
  const collision = modelCollisions(request.collisions)
  const gltf = { src: rel, visibleMeshesCollisionMask: 3, ...collision }
  const pose = Object.fromEntries((['position', 'rotation', 'scale'] as const).filter((k) => object(request[k])).map((k) => [k, request[k]]))
  try {
    if (request.into !== undefined) {
      const id = entity(request.into)
      await placeOn(id, rel, collision, pose)
      return { id, model: rel, components: state.snapshot[id] }
    }
    const created = await browserSceneRequest({
      type: 'createEntity', name: request.name ?? fallbackName, parent: request.parent,
      components: { Transform: { position: { x: 8, y: 0, z: 8 }, ...pose }, GltfContainer: gltf }
    }, signal, settings)
    return { ...(object(created) ? created : {}), model: rel }
  } finally {
    // new content can re-instance the scene, which drops the editor's pick colliders
    void uiResyncScene()
  }
}

// model scripts are for editing, not for players: keep them out of the published scene
// one at a time: two builds at once would each read the list without the line and both add it
let ignoring: Promise<void> = Promise.resolve()
function ignoreModelScripts(): Promise<void> {
  ignoring = ignoring.then(addModelScriptsIgnore, addModelScriptsIgnore)
  return ignoring
}

async function addModelScriptsIgnore(): Promise<void> {
  const current = new TextDecoder('utf-8', { fatal: true }).decode(await readOptionalProjectFile('.dclignore'))
  const next = modelScriptExclusion(current)
  if (next !== current) await dataLayerSaveFile('.dclignore', next)
}

const ICON_CREDITS = `${ICON_DIR}/CREDITS.md`

// list and write in turn: icons added together could each list before the others' PNGs land and leave them out
let crediting: Promise<void> = Promise.resolve()
function creditIcon(index: IconIndex, path: string): Promise<void> {
  const update = async (): Promise<void> => {
    const files = await dataLayerListFiles()
    await dataLayerSaveFile(ICON_CREDITS, iconCredits(index, files.includes(path) ? files : [...files, path]))
  }
  crediting = crediting.then(update, update)
  return crediting
}
