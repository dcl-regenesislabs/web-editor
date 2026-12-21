// The batch scene changes behind scene_request's placePrefab, setParams and
// attachScript: placing a prefab, naming it, sizing it, setting a script param
// on it or on something already placed, attaching a script to a named entity.
//
// One thing is resolved rather than copied: a `PrefabRef` param stores a prefab
// UUID and the assistant only ever sees NAMES, so a name arrives here and
// request-format's resolvePrefabRef turns it into an id — refusing, with the
// reason, when the name is unknown, shared by two prefabs, or points at a prefab
// that is not Spawnable.
//
// Two rules make this safe. Every mutation runs through the same click path a
// human uses (uiPlaceLibraryPrefab / uiSetComponentValue / attachScript), so undo,
// autosave and the bus mirror come for free and there is no invertible-manifest
// machinery to get wrong. And every failure is local: an unknown request type or
// an entity name that doesn't resolve skips that one request and adds a notice
// line — the rest of the batch still lands.
import { isReservedEntity, object } from '@dcl-editor/contract'
import { isUiEntity, state } from '@scene/state'
import { flushPendingSave } from '../core/autosave'
import { entityName, nameKey } from '@scene/custom-components'
import { type PrefabPlacement, uiPlaceLibraryPrefab, uiPlacePrefab } from '../actions/prefabs'
import { uiSyncSpawnSpotFromSnapshot } from '../actions/spawn-spot'
import { prefabStore, refreshLibrary, refreshPrefabs } from '../panels/prefab-store'
import { revealInTree } from '../panels/reveal'
import { setScriptParams } from '../script/params'
import { dataLayerReadFile } from '../engine/datalayer'
import { ambiguousAttachedExports } from '../prefabs/codegen'
import { prefabAssetId } from '../prefabs/provenance'
import { attachScript, scriptItems } from '../script/attach'
import { parseLayout } from '../script/parser'
import { prefabOptions } from './prefab-options'
import { baseName } from '../script/project-files'
import { log } from '../log'
import {
  parseRequests,
  resolveEntityRef,
  resolvePrefabSource,
  type AttachScriptRequest,
  type PlacePrefabRequest,
  type PrefabRefChoice,
  type SetParamsRequest
} from './request-format'

/** One line for the turn's tool strip, in the shape AiPanel already renders. */
export interface RequestOutcome {
  tool: string
  detail: string
}

export interface RequestRun {
  rootId?: string
  visualId?: string
  guide?: string
  paramOptions?: Record<string, string[]>
  outcomes: RequestOutcome[]
  /** Things that were skipped — surfaced once, as a single notice. */
  problems: string[]
  /** Scripts a request attached. */
  attached: string[]
}

function labelOf(entityId: string): string {
  return entityName(state.snapshot, entityId) ?? `#${entityId}`
}

function prefabChoices(): PrefabRefChoice[] {
  return prefabStore.items.map((item) => ({
    id: item.data.id,
    name: item.data.name,
    folder: item.folder
  }))
}

async function prefabSources(): Promise<{ folders: string[]; refs: string[] }> {
  await refreshLibrary()
  return {
    folders: prefabStore.items.map((item) => item.folder),
    refs: prefabStore.library.map((entry) => entry.ref)
  }
}

export interface PlacementRun {
  refs?: string[]
  parents?: Map<string, string | null>
  needsSave?: boolean
  described?: Set<string>
}

async function runPlace(
  request: PlacePrefabRequest,
  sources: { folders: string[]; refs: string[] },
  out: RequestRun,
  group: PlacementRun
): Promise<void> {
  // A failed or auto-renamed parent must never attach its children to a pre-existing namesake.
  const parents = (group.parents ??= new Map<string, string | null>())
  const requestedName = request.name && nameKey(request.name)
  const plannedParent = request.parent && parents.get(nameKey(request.parent))
  if (requestedName) parents.set(requestedName, null)
  const source = resolvePrefabSource(request.slug, sources.folders, sources.refs)
  if (source === null) {
    out.problems.push(`there is no "${request.slug}" prefab, so nothing was placed`)
    return
  }
  let parent: number | undefined
  if (request.parent !== undefined && request.parent !== '0') {
    const id = plannedParent === undefined ? resolveEntityRef(state.snapshot, request.parent) : plannedParent
    if (id === null || isReservedEntity(id) || isUiEntity(state.snapshot, id)) {
      out.problems.push(`"${request.slug}" was not placed: no editable parent matches "${request.parent}"`)
      return
    }
    parent = Number(id)
  }
  const placement: PrefabPlacement = {
    deferScriptSave: () => { group.needsSave = true },
    position: request.position,
    scale: request.scale,
    rotation: request.rotation,
    name: request.name,
    parent,
    problems: []
  }
  const rootId =
    source.kind === 'library'
      ? await uiPlaceLibraryPrefab(source.ref, 'assistant', placement)
      : await uiPlacePrefab(source.folder, 'assistant', placement)
  const problems = placement.problems ?? []
  if (rootId === null) {
    out.problems.push(`"${request.slug}" could not be placed${problems.length > 0 ? `: ${problems.join('; ')}` : ''}`)
    return
  }
  out.rootId = rootId
  delete out.visualId
  delete out.guide
  delete out.paramOptions
  const key = source.kind === 'project' ? source.folder : source.ref
  const described = (group.described ??= new Set<string>())
  if (!described.has(key)) {
    const assetId = prefabAssetId(state.snapshot[rootId])
    const copies = prefabStore.items.filter(item => source.kind === 'project' ? item.folder === source.folder : item.data.id === assetId)
    if (copies.length === 1 && copies[0].hasGuide) out.guide = copies[0].folder + '/ai.md'
    const options = prefabOptions(scriptItems(rootId).map(s => parseLayout(s.layout)?.params))
    if (options) out.paramOptions = options
    described.add(key)
  }
  if (source.kind === 'library' && source.ref === 'builtin:work-station') {
    const surfaces = Object.entries(state.snapshot).filter(([, child]) =>
      object(child.Transform) && String(child.Transform.parent) === rootId && object(child.MeshRenderer))
    if (surfaces.length === 1) out.visualId = surfaces[0][0]
  }
  if (requestedName) parents.set(requestedName, rootId)
  for (const problem of problems) out.problems.push(`"${request.slug}" was placed, but ${problem}`)
  out.outcomes.push({ tool: 'Placed', detail: labelOf(rootId) })
  // Read AFTER the placement: a library prefab copies itself into the project on
  // the way in, so an earlier request this turn may have added the very prefab a
  // later param names.
  if (request.params !== undefined) {
    const applied = await setScriptParams(rootId, request.params, prefabChoices(), out.problems)
    // The inspector's dropdown materializes the Spawn Spot marker; a param the
    // assistant writes must land the same way or 'custom spot' silently means
    // nothing until a human re-picks it.
    await uiSyncSpawnSpotFromSnapshot(rootId, applied)
  }
  // Instantiation already revealed it, but that fires before the snapshot has the
  // new entity, so the tree had nothing to scroll to yet. Ask again now the row
  // exists — same signal a manual placement uses, so the assistant's add lands on
  // the same visible row.
  revealInTree(rootId)
}

async function runAttach(
  request: AttachScriptRequest,
  fallbackTarget: string | null,
  out: RequestRun
): Promise<void> {
  // The AI naming a target is the point: with nothing selected, the script still
  // lands on the door the roster told it about.
  const target = request.to === undefined ? fallbackTarget : resolveEntityRef(state.snapshot, request.to)
  if (target === null || state.snapshot[target] === undefined) {
    out.problems.push(
      request.to === undefined
        ? `nothing was selected, so ${baseName(request.script)} was left unattached`
        : `there is no entity called "${request.to}", so ${baseName(request.script)} was left unattached`
    )
    return
  }
  let source: string
  try {
    source = await dataLayerReadFile(request.script)
  } catch (error) {
    out.problems.push(`${request.script}: could not read the script. ${error instanceof Error ? error.message : String(error)}`)
    return
  }
  const problem = ambiguousAttachedExports(request.script, source)
  if (problem !== undefined) {
    out.problems.push(problem)
    return
  }
  if (await attachScript(target, request.script, source)) {
    out.outcomes.push({ tool: 'Attached', detail: `${baseName(request.script)} to ${labelOf(target)}` })
  }
  out.attached.push(request.script)
}

async function runSetParams(request: SetParamsRequest, out: RequestRun): Promise<void> {
  const target = resolveEntityRef(state.snapshot, request.to)
  if (target === null || state.snapshot[target] === undefined) {
    out.problems.push(`there is no entity called "${request.to}", so its settings were left alone`)
    return
  }
  const applied = await setScriptParams(target, request.params, prefabChoices(), out.problems)
  await uiSyncSpawnSpotFromSnapshot(target, applied)
  if (applied.length > 0) {
    out.outcomes.push({ tool: 'Set', detail: `${applied.join(', ')} on ${labelOf(target)}` })
  }
}

export async function runRequestText(text: string, fallbackTarget: string | null, group?: PlacementRun): Promise<RequestRun> {
  const parsed = parseRequests(text)
  const out: RequestRun = { outcomes: [], problems: [...parsed.problems], attached: [] }
  if (parsed.requests.length === 0) return out

  // Any param may be a PrefabRef, so the project's prefabs are read whenever a
  // request carries settings; the library (a second, slower round trip) only
  // when something is actually being placed.
  const placing = parsed.requests.some((r) => r.type === 'placePrefab')
  const needsPrefabs = placing || parsed.requests.some((r) => r.type === 'setParams')
  if (needsPrefabs && group?.refs === undefined) await refreshPrefabs()
  // A new library copy refreshes the project store. Its local folder may be used by the very next placement.
  const sources = group?.refs !== undefined ? { refs: group.refs, folders: prefabStore.items.map(item => item.folder) }
    : placing ? await prefabSources() : { folders: [], refs: [] }
  if (placing && group) group.refs = sources.refs

  const run: PlacementRun = group ?? {}
  for (const request of parsed.requests) {
    try {
      if (request.type === 'placePrefab') await runPlace(request, sources, out, run)
      else if (request.type === 'setParams') await runSetParams(request, out)
      else await runAttach(request, fallbackTarget, out)
    } catch (e) {
      log.error('assistant request failed', request, e)
      out.problems.push(`one of the assistant's changes failed: ${String(e)}`)
    }
  }
  // Script defaults are replaced only after placement. Batches flush once in their caller.
  if (!group && run.needsSave && !(await flushPendingSave()).ok)
    out.problems.push('Scripted placement applied but the save failed. Check the scene before retrying.')
  return out
}
