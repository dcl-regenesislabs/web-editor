import { buildAvatar } from './avatar-build'
import { rememberBounds } from './model-framing'
import { buildDistrict } from './district'
import { groundFor, interiorGround, terrainScript, TERRAIN_NAME, TERRAIN_SCRIPT } from '../actions/terrain-ground'
import { parcelRects } from '../features/editor/scene-check-space'
import { WEATHER_NAME, WEATHER_SCRIPT, weatherSource } from './district-weather'
import { attachScript } from '../script/attach'
import { isReservedEntity, MAX_MODEL_COPIES, MODEL_TARGET_HAS_ATTACHMENTS, modelCopies, modelSlug, object, SCENE_DESIGN_PATH, type ModelCopy } from '@dcl-editor/contract'
import { MODEL_LIMIT_ERROR } from '../../../contract/src/model-budget'
import { state, componentKey, isUiEntity, isRuntimeEntity, provenanceBaseline } from '@scene/state'
import { toEngineValue } from '@scene/schema'
import { cmd } from '../engine/cmd'
import { entityName, nameKey, NAME_COMPONENT } from '@scene/custom-components'
import { isAllowedComponent } from '@scene/allowed-components'
import { uiAddEntity, uiDeleteEntityRecursive } from '../actions/entities'
import { lightScene } from './scene-light'
import { merged } from './merge-patch'
import { uiDeleteComponent, uiSetComponentValue, uiSetEntityFlag } from '../actions/components'
import { SPAWNABLES_PATH } from '../prefabs/codegen'
import { registeredPrefabIds } from '../prefabs/registry-ids'
import { missingVisual, visualSources } from '../features/editor/scene-check-spawn-visuals'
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
import { dataLayerListFiles, dataLayerReadFile, dataLayerReadFileBytes, dataLayerSaveFile, dataLayerSaveFileBytes } from '../engine/datalayer'
import { checkExport, checkReviewedClips } from '../clip-motion'
import { inspectModel } from '../model-info'
import { announceBuiltModel } from '../features/ai/built-models'
import { buildCodeModel, overBudget, modelBudgetWarnings, MODEL_BUDGET } from './code-model'
import { modelLimits } from '../three/protocol'
import { modelStats, optimizePlacedModel } from './optimize-model'
import { generatedModelPath } from './generated-model-path'
import { sha256Hex } from '../prefabs/hashes'
import { previewCodeModel } from './model-preview'
import { fitModelHeight, fitNewDisplay, hasPlacementScale, modelCollisions, replacementPose, staleAnimator, stationSurface, workSurface, type Bounds as ModelBounds } from './model-placement'
import { ignoreModelScripts, modelSource } from './model-source'
import { changedModels, modelBinding } from './model-design'
import { previewCatalogModels } from './catalog-preview'
import { log } from '../log'
import { LIBRARY, MATERIAL_MAPS, materialFile } from '../three/materials'
import { soundBytes } from './library-bytes'
import { prepareModelExport, saveModelFiles } from './model-delivery'
import { SOUND_KINDS, findSounds, isSoundKind, isSoundName, soundInfo, soundProjectPath } from '../sounds'
import { sceneBudget, sceneTextures, storedModelHeight } from '../scene-budget'
import { isFlatModel, searchModels } from './model-search'
import { ICON_DIR, iconCredit, iconCredits, iconPath, iconSvg, loadIconIndex, searchIcons, type IconIndex } from './icon-library'
import { ICON_SIZES, iconPng } from './icon-png'
import { uiResyncScene } from '../actions/assets'
import { runRequestText, type PlacementRun } from './requests'
import { batchAnswer, type BatchAnswer, type BatchOutcome } from './batch-answer'
import { createInOnePass, creationRun, engineJson, ownRun } from './batch-runs'
import { needEditMode, takeScene } from './edit-mode'
import { resolveEntityRef } from './request-format'
import { sceneOutline } from './roster'
import { refreshSceneChecks } from '../features/editor/scene-check-context'
import { materialsGrowthWarning } from '../features/editor/scene-check-budget'
import { isPictureRequest, pictureRequest } from './picture-requests'
import { deleteSpareFiles, deploySize } from '../deploy-files'

function entity(ref: unknown): string {
  if (typeof ref !== 'string') throw new Error('An entity id or unique name is required.')
  const id = resolveEntityRef(state.snapshot, ref)
  if (id === null || isReservedEntity(id) || isUiEntity(state.snapshot, id)) throw new Error('No editable entity matches that reference.')
  return id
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
    if (JSON.stringify(state.snapshot[id]?.[name] ?? null) !== before) throw new Error('The component changed before placement.')
  }
  await uiSetComponentValue(key, id, name, json)
  if (state.editStatus.get(key) !== '✓ set') throw new Error('The editor could not apply that component.')
}

const MAX_MODEL_MATCHES = 20
const MAX_ICON_MATCHES = 40
// the whole effect list fits one answer
const MAX_SOUND_MATCHES = 100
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
  landscapeTerrain?: unknown
  permissions?: unknown
  spawnPoints?: unknown
  parcels?: unknown
  base?: unknown
  fitArea?: unknown
  thumbnailPath?: unknown
  title?: unknown
}

export type SceneSettingsEditor = (settings: AssistantSceneSettings) => Promise<unknown>

function originalPose(transform: unknown): boolean {
  if (transform === undefined) return true
  if (!object(transform) || transform.parent) return false
  const { position, rotation, scale } = transform
  return (!object(position) || !(position.x || position.y || position.z)) &&
    (!object(rotation) || (!(rotation.x || rotation.y || rotation.z) && (rotation.w ?? 1) === 1)) &&
    (!object(scale) || ['x', 'y', 'z'].every(axis => (scale[axis] ?? 1) === 1))
}

async function prepareInterior(signal: AbortSignal): Promise<void> {
  const hash = 'f2bddd396a9d6008a287a1273feadfe87cf8debcf339ce4464fc6da542bbedd7'
  const src = `models/terrain-${hash.slice(0, 8)}.glb`
  const matches = Object.keys(state.snapshot).filter(id => {
    const model = state.snapshot[id].GltfContainer
    return object(model) && model.src === src
  })
  const [into] = matches
  if (matches.length !== 1 || entityName(state.snapshot, into) !== TERRAIN_NAME) return
  const script = await dataLayerReadFile(TERRAIN_SCRIPT).catch(() => '')
  if (script.replace(/\r\n/g, '\n') !== terrainScript('meadow', [64, 64], 11)) return
  if (await sha256Hex(await dataLayerReadFileBytes(src)) !== hash || !originalPose(state.snapshot[into]?.Transform)) return
  const rects = parcelRects(state.snapshot, state.scene?.parcels)
  if (!rects) throw Error('Wait for the scene parcels before fitting the interior.')
  await buildModel({ into, code: interiorGround(groundFor(rects)), collisions: 'model' }, signal, undefined, false)
}

async function assistantCatalog(signal: AbortSignal) {
  try {
    return await loadModelCatalog()
  } catch (cause) {
    signal.throwIfAborted()
    log.warn('Model catalog unavailable', cause)
    throw Error('Model catalog unavailable. Skip further searches this turn. Use build_models if generated art fits the request. For catalog-only requests report the outage.')
  }
}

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
    const outcomeOf = async (item: unknown, group?: PlacementRun): Promise<BatchOutcome> => {
      try {
        if (group) {
          await needEditMode(signal)
          const result = await asAssistant(() => runRequestText(JSON.stringify([item]), state.activeEntity, group))
          return { ok: true, result }
        }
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
      if (type === 'placePrefab') {
        const group: PlacementRun = {}
        let next = item
        while (object(next) && next.type === 'placePrefab' && !signal.aborted) {
          results.push({ type, outcome: await outcomeOf(next, group) })
          next = items[++i]
        }
        i--
        if (group.needsSave && !(await flushPendingSave()).ok) {
          return { ...batchAnswer(results), cutShort: 'Scripted placements applied but the save failed. Check the scene before retrying.' }
        }
        if (signal.aborted) return stopped()
        continue
      }
      if (type === 'createEntity') {
        const run = creationRun(items, i)
        if (run.length > 1) {
          const outcomes = await createInOnePass(run, signal, outcomeOf)
          if (signal.aborted && outcomes === null) return stopped()
          // null: the scene plays or a parent changed meanwhile, so each goes the single way, which says why
          if (outcomes !== null) {
            for (const outcome of outcomes) results.push({ type, outcome })
            i += run.length - 1
            continue
          }
        }
      }
      const together = ownRun(items, i)
      if (together > 0) {
        for (const outcome of await Promise.all(items.slice(i, i + together).map(entry => outcomeOf(entry)))) results.push({ type, outcome })
        i += together - 1
        continue
      }
      results.push({ type, outcome: await outcomeOf(item) })
    }
    return batchAnswer(results)
  }
  if (request.type === 'sceneSettings') {
    if (settings === undefined) throw new Error('Scene settings cannot be changed here.')
    const result = await settings({
      permissions: request.permissions, spawnPoints: request.spawnPoints, landscapeTerrain: request.landscapeTerrain,
      parcels: request.parcels, base: request.base, fitArea: request.fitArea, title: request.title
    })
    if (request.interior === true && request.fitArea && request.landscapeTerrain === false && object(result) && result.previewReady === true) {
      await prepareInterior(signal)
    }
    return result
  }
  if (isPictureRequest(request.type)) return pictureRequest(request, signal, settings)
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
  if (request.type === 'deploySize') {
    // which files are spare is read off the scene as authored, which a running one is not
    await needEditMode(signal)
    return deploySize()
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
    const assets = await assistantCatalog(signal)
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
    await assistantCatalog(signal)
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
  if (request.type === 'sceneLight') return lightScene(request)
  if (request.type === 'optimizeModel') return optimizePlacedModel(request, signal, { entity, needEditMode, setComponent })
  if (request.type === 'buildModel' && request.avatar !== undefined) {
    return buildAvatar(request, signal, needEditMode)
  }
  if (request.type === 'buildModel' && request.district !== undefined) {
    if (request.into !== 'Terrain' || Object.keys(request).some(key => !['type', 'into', 'district'].includes(key)))
      throw Error('Use only buildModel, into Terrain and district for a fresh settlement.')
    return buildDistrict(request.district, {
      terrain: state.snapshot[entity('Terrain')]?.GltfContainer,
      occupied: name => Object.keys(state.snapshot).some(id => nameKey(entityName(state.snapshot, id) ?? '') === nameKey(name)),
      // a district takes minutes: a layer placed after Play started would be runtime-only and gone on Stop
      editing: () => takeScene(signal),
      build: part => buildModel(part, signal, settings, false),
      light: lightScene,
      weather: async spec => {
        const { texture, source, svg, origin } = weatherSource(spec)
        const bytes = await iconPng(svg, 64)
        const files = await dataLayerListFiles()
        if (files.includes(WEATHER_SCRIPT) || files.includes(texture)) throw Error('Weather files changed. Inspect them first.')
        signal.throwIfAborted()
        await dataLayerSaveFileBytes(texture, bytes)
        await ensureContentMapped(texture)
        await dataLayerSaveFile(WEATHER_SCRIPT, source)
        signal.throwIfAborted()
        const created = await browserSceneRequest({
          type: 'createEntity', name: WEATHER_NAME,
          components: { Transform: { position: origin } }
        }, signal, settings)
        if (!object(created) || typeof created.id !== 'string' || created.failed || !await attachScript(created.id, WEATHER_SCRIPT, source))
          throw Error('Could not attach DistrictWeather. Inspect the weather entity and retry the attachment.')
        return { id: created.id, script: WEATHER_SCRIPT, texture }
      },
      settings
    }, signal)
  }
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
  if (request.type === 'deleteFiles') return deleteSpareFiles(request.paths)
  if (request.type === 'createPrefab') {
    const id = entity(request.from)
    const spawnedOnly = request.spawnedOnly !== false
    const assetId = prefabAssetId(state.snapshot[id])
    const items = assetId === null ? [] : await refreshPrefabs()
    const existing = [...items, ...prefabStore.items].find((item) => item.data.id === assetId)
    const name = typeof request.name === 'string' && request.name.trim() ? request.name.trim() : entityName(state.snapshot, id) ?? 'Prefab'
    if (name.length > 100) throw new Error('Choose a prefab name of 1–100 characters.')
    const refresh = request.refresh === true
    if (existing && !refresh && spawnedOnly && visualSources(state.snapshot)(id)) {
      const file = existing.folder + '/composite.json'
      const issue = missingVisual(parsePrefabComposite(await dataLayerReadFile(file), file), id)
      if (issue) throw new Error(issue)
    }
    if (refresh && existing === undefined) throw new Error('Refresh needs an existing project prefab. Use createPrefab without refresh for a new source.')
    const updated = refresh && existing ? await uiSaveOverPrefab(existing.folder, id, { validate: true }) : undefined
    if (updated && !updated.ok) throw new Error(updated.error ?? 'The prefab could not be refreshed.')
    const made = existing !== undefined
      ? { id: existing.data.id, folder: existing.folder, name: existing.data.name, warnings: updated?.warnings ?? [] }
      : await createPrefabFrom([id], name, { spawnedOnly, library: false, validateScripts: true })
    await uiSetSpawnedOnly(id, spawnedOnly)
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

function subtree(id: string): string[] {
  const out = [id]
  for (let i = 0; i < out.length; i++) {
    for (const [child, components] of Object.entries(state.snapshot)) {
      if (object(components.Transform) && String(components.Transform.parent) === out[i]) out.push(child)
    }
  }
  return out
}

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
  if (!object(previous) || typeof previous.src !== 'string' || generatedModelPath(previous.src)?.slug !== slug) return []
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
  rel: string, collisions: unknown, held: ReadonlySet<string>, bounds?: ModelBounds): Promise<Array<Record<string, unknown>>> {
  const done = new Set<string>(into === undefined ? [] : [into])
  // a copy that cannot take the model is answered, not thrown: a throw would fail the build and `into` with it
  const place = async (ref: string, label: string, own: unknown): Promise<Record<string, unknown>> => {
    try {
      checkModelTarget({ into: ref, collisions: own })
      const id = entity(ref)
      if (done.has(id)) throw new Error('It is already a target of this model.')
      if (modelTargetsInFlight.has(id) && !held.has(id)) throw new Error(MODEL_TARGET_IN_FLIGHT)
      done.add(id)
      const replacedPrimitive = await placeOn(id, rel, modelCollisions(own), {}, bounds)
      return { into: label, id, ...(replacedPrimitive ? { replacedPrimitive } : {}) }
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
async function placeOn(id: string, rel: string, collision: Record<string, number>, pose: Record<string, unknown>, bounds?: ModelBounds): Promise<boolean> {
  const previous = state.snapshot[id]?.GltfContainer
  const replacingModel = object(previous) && typeof previous.src === 'string' && previous.src !== ''
  const replacingPrimitive = !replacingModel && object(state.snapshot[id]?.MeshRenderer)
  await setComponent(id, 'GltfContainer', replacingModel ? { src: rel, ...collision } : { src: rel, visibleMeshesCollisionMask: 3, ...collision }, null, true)
  if (replacingPrimitive) {
    const transform = replacementPose(state.snapshot[id], pose, subtree(id).length === 1 ? bounds : undefined)
    for (const name of ['MeshRenderer', 'Material', 'MeshCollider']) if (state.snapshot[id]?.[name] !== undefined) uiDeleteComponent(id, name)
    await setComponent(id, 'Transform', transform, null, true)
  } else if (Object.keys(pose).length > 0) {
    await setComponent(id, 'Transform', pose, null, true)
  }
  return replacingPrimitive
}

export async function refreshDesignModels(files: ReadonlyMap<string, Uint8Array>, signal: AbortSignal, designEdited: boolean) {
  if (!files.has(SCENE_DESIGN_PATH)) return []
  await needEditMode(signal)
  const targets = new Map<string, string>()
  const baseline = provenanceBaseline()
  for (const [id, { GltfContainer: gltf }] of Object.entries(state.snapshot)) {
    if (!object(gltf) || typeof gltf.src !== 'string' || targets.has(gltf.src) || isReservedEntity(id) ||
        isUiEntity(state.snapshot, id) || isRuntimeEntity(id, baseline)) continue
    targets.set(gltf.src, id)
  }
  const changes = await changedModels(files, targets, designEdited)
  const rebuilt: string[] = []
  for (const { model, bytes, sourceHash, ...request } of changes) {
    signal.throwIfAborted()
    const info = inspectModel(bytes, 'generated')
    const moving = info.clipDetails?.filter(clip => clip.changing).map(clip => clip.name)
    const reviewOf = { model, sourceHash, clips: info.animations, moving }
    const result = await asAssistant(() => buildModel({ ...request, reviewOf, autoplay: false }, signal, undefined, false))
    if (Array.isArray(result.also) && result.also.some(copy => object(copy) && copy.refused))
      throw Error('Some copies of ' + model + ' changed while rebuilding. Inspect them and build again.')
    rebuilt.push(request.script)
  }
  return rebuilt
}

export async function buildModel(request: Record<string, unknown>, signal: AbortSignal, settings?: SceneSettingsEditor, withPreview = true): Promise<Record<string, unknown>> {
  if (typeof request.into === 'string' && !request.position && !request.scale && !request.rotation && !request.reviewOf) {
    const surface = stationSurface(state.snapshot, entity(request.into))
    if (surface) request = { ...request, into: surface }
  }
  checkModelTarget(request)
  const copies = modelCopies(request.also)
  if (copies === null) throw new Error(`also lists up to ${MAX_MODEL_COPIES} other targets of the model: names or ids, or {into, collisions}.`)
  for (const copy of copies) copy.into = stationSurface(state.snapshot, resolveEntityRef(state.snapshot, copy.into) ?? '') ?? copy.into
  const target = request.into === undefined ? undefined : entity(request.into)
  if (target !== undefined && modelTargetsInFlight.has(target)) throw new Error(`${MODEL_TARGET_IN_FLIGHT} Wait for it to finish, then build again.`)
  const held = new Set([target, ...copies.map((copy) => resolveEntityRef(state.snapshot, copy.into))]
    .filter((id): id is string => typeof id === 'string' && !modelTargetsInFlight.has(id)))
  for (const id of held) modelTargetsInFlight.add(id)
  try {
    return await buildHeldModel(request, copies, held, signal, settings, withPreview, target)
  } finally {
    for (const id of held) modelTargetsInFlight.delete(id)
  }
}

async function buildHeldModel(request: Record<string, unknown>, copies: ModelCopy[], held: ReadonlySet<string>, signal: AbortSignal,
  settings: SceneSettingsEditor | undefined, withPreview: boolean, target?: string): Promise<Record<string, unknown>> {
  const name = typeof request.name === 'string' && request.name.trim() !== '' ? request.name
    : target === undefined ? '' : entityName(state.snapshot, target) ?? String(request.into)
  const slug = modelSlug(name)
  if (slug === '' || slug.length > 60) throw new Error('buildModel needs name (or into): 1–60 letters or digits.')
  const { code, script, sceneDesign } = await modelSource(request)
  const scriptPath = script ?? `models/src/${slug}.js`
  const detail = request.detail
  if (detail !== undefined && detail !== 'high') throw new Error('buildModel detail must be "high" or omitted.')
  const buildStarted = performance.now()
  const { bytes: raw, library, warnings, notes, times, atmosphere, surfaces, designInputs } = await buildCodeModel(code, name, signal, workSurface(state.snapshot, request, target), detail, sceneDesign)
  const { bytes, info, sourceTextures } = await prepareModelExport(raw, detail, signal)
  const modelBuildMs = Math.round(performance.now() - buildStarted)
  if (sourceTextures.length) notes.push('Textures resized for Decentraland. Original images saved in models/src/.')
  checkExport(info.clipDetails ?? [], warnings)
  // the only files a built model may point at are the shared materials written beside it
  const allowed = new Map(library.flatMap((name) => MATERIAL_MAPS.map((map) => [materialFile(name, map), { name, map }] as const)))
  const outside = info.sharedImages.filter((uri) => !allowed.has(uri))
  if (info.externalResources.some((uri) => !info.sharedImages.includes(uri)) || outside.length > 0) throw new Error('The model refers to files outside the shared materials.')
  const stats = modelStats(info)
  const over = overBudget(stats, info.textureProblems, detail)
  if (over.length > 0) throw new Error(`${MODEL_LIMIT_ERROR} (${over.join(', ')}); simplify it and build again.`)
  const advice = modelBudgetWarnings(stats)
  // a rebuild gets a new path, so the engine loads it instead of a cached copy
  const rel = `models/${slug}-${(await sha256Hex(bytes)).slice(0, 8)}.glb`
  await ignoreModelScripts()
  const source = new TextEncoder().encode(code)
  const sourceHash = await sha256Hex(source)
  if (request.reviewOf !== undefined) {
    const previous = request.reviewOf
    const original = await dataLayerReadFileBytes(scriptPath)
    const hash = await sha256Hex(original)
    const current = state.snapshot[entity(request.into)]?.GltfContainer
    if (!object(previous) || !object(current) || current.src !== previous.model || previous.sourceHash !== hash) {
      throw new Error('Model changed during review. Inspect it again.')
    }
    checkReviewedClips(previous, info.clipDetails)
    signal.throwIfAborted()
  }
  const { saveMs, mapMs, placeStarted, mapped } = await saveModelFiles({
    rel, bytes, sourceTextures, scriptPath, source: request.script === undefined ? source : undefined, images: info.sharedImages, allowed
  })
  if (sceneDesign) {
    const binding = await modelBinding(rel, name, scriptPath, sourceHash, detail, sceneDesign, designInputs)
    await dataLayerSaveFileBytes(binding.path, binding.bytes)
  }
  if (!mapped) {
    warnings.push('The model or its shared textures will appear after the next scene build.')
  }
  // before the scene is read: a running game's entities are not the ones the model goes on
  await needEditMode(signal)
  const into = request.into === undefined ? undefined : entity(request.into)
  const collisions = request.collisions ?? (atmosphere ? 'none' : undefined)
  const earlier = earlierCopies(into, slug, rel, collisions)
  // the old build stays: undo can still point the entity back at it, and Assets can delete it
  const before = await sceneBudget()
  let display
  if (request.nearSpawn === true && into && info.bounds && !request.reviewOf && !request.script) {
    try {
      const config: unknown = JSON.parse(await dataLayerReadFile('scene.json'))
      display = fitNewDisplay(config, state.snapshot, into, info.bounds,
        request.showcase === true && info.animations.length === 0 && !copies.length)
    } catch (error) {
      log.warn('display fit failed', error)
      warnings.push('No confirmed space for a larger display. Check the placement and starting camera before finishing.')
    }
    signal.throwIfAborted()
  }
  const displayScale = display?.scale?.x
  await needEditMode(signal)
  if (object(request.reviewOf)) {
    const current = state.snapshot[entity(request.into)]?.GltfContainer
    if (!object(current) || current.src !== request.reviewOf.model) throw Error('Model changed during review. Inspect it again.')
  }
  const placed = await placeGltf({ ...request, collisions, ...display, name: request.into === undefined ? name : undefined }, rel, name, signal, settings, info.bounds)
  const also = await placeCopies(copies, earlier, typeof placed.id === 'string' ? placed.id : undefined, rel, collisions, held, info.bounds)
  if (info.animations?.length && request.autoplay !== false) {
    const states = info.animations.map((clip, i) => ({ clip, playing: i === 0, loop: true, speed: 1, weight: 1 }))
    for (const { id } of [placed, ...also]) {
      if (typeof id !== 'string' || !state.snapshot[id] || !staleAnimator(state.snapshot[id].Animator, info.animations)) continue
      try {
        await setComponent(id, 'Animator', { states }, state.snapshot[id].Animator ?? null, false, () => {
          const current = state.snapshot[id]?.GltfContainer
          if (!object(current) || current.src !== rel) throw Error('The model changed before playback.')
        })
      } catch (error) {
        log.warn('autoplay Animator not written', id, error)
        warnings.push('Could not start animation on #' + id + '. Check its Animator in Play.')
      }
    }
  }
  rememberBounds(rel, info.bounds)
  announceBuiltModel({ name, path: rel, triangles: stats.triangles })
  let preview
  const previewStarted = performance.now()
  const delivery = {
    saveMs, mapMs,
    placementMs: Math.round(previewStarted - placeStarted),
    mapped
  }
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
    advice.push(`The scene now uses ${scene.used.textures} textures (recommended ${scene.limits.textures}). ` +
      'Check desktop and mobile performance. Reuse shared materials or use relief:false and finish:false on distant surfaces if needed.')
  }
  const overMaterials = materialsGrowthWarning(before, scene)
  if (overMaterials !== null) advice.push(overMaterials)
  warnings.push(...advice)
  if (typeof placed.id === 'string' && atmosphere && request.script === undefined) await uiSetEntityFlag(placed.id, 'inspector::Lock', true)
  return { ...placed, ...(name === TERRAIN_NAME && surfaces ? { surfaces } : {}), ...(displayScale ? { displayScale } : {}), ...(also.length > 0 ? { also } : {}), script: scriptPath, sourceHash, stats, clips: info.animations, clipDetails: info.clipDetails, materials: library, modelBuildMs, times, delivery, previewMs, preview, ...(notes.length > 0 ? { notes } : {}), ...(warnings.length > 0 ? { warnings } : {}), budget: MODEL_BUDGET, limits: modelLimits(detail), kb: Math.round(bytes.length / 1024), scene }
}

// Puts a model file on a new entity, or turns the `into` stand-in into it in place.
async function placeGltf(request: Record<string, unknown>, rel: string, fallbackName: string, signal: AbortSignal, settings?: SceneSettingsEditor, bounds?: ModelBounds): Promise<Record<string, unknown>> {
  checkModelTarget(request)
  const collision = modelCollisions(request.collisions)
  const gltf = { src: rel, visibleMeshesCollisionMask: 3, ...collision }
  const pose = Object.fromEntries((['position', 'rotation', 'scale'] as const).filter((k) => object(request[k])).map((k) => [k, request[k]]))
  try {
    if (request.into !== undefined) {
      const id = entity(request.into)
      const replacedPrimitive = await placeOn(id, rel, collision, pose, bounds)
      return { id, model: rel, components: state.snapshot[id], ...(replacedPrimitive ? { replacedPrimitive } : {}) }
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
