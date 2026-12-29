// Publish flow (module singleton state machine).
// checking:  reading the scene's own parcels and who is standing on them
// review:    one decision is waiting — a scene would be replaced, or the world
//            couldn't be read
// building:  the shell is building the scene
// uploading: the hosting page confirms and signs, and the shell uploads
//
// The shell publishes by itself (`publishScene`), and only ever adds to a world.
// Everything that could replace someone's work is decided before it starts.
import { useSyncExternalStore } from 'react'
import type { EditorShell, PublishCause, PublishProgress, ScenePublishResult } from '@dcl-editor/contract'
import { flushPendingSave } from '../../core/autosave'
import { canSign, getAccount } from '../account/auth'
import { worldsServer } from '../worlds/endpoints'
import { fetchWorldScenes } from '../worlds/inventory'
import { refreshWorlds, worldSceneCount } from '../worlds/worlds-store'
import { conflictsFor, fetchScenesAt, leaseChanged, leaseOf, nearestFreeFootprint } from './publish-conflict'
import type { Footprint, OccupyingScene } from './publish-conflict'
import {
  leaseChangedMessage,
  MOVE_UNAVAILABLE,
  moveUnreadableLine,
  SIGN_IN_TO_PUBLISH,
  UNREADABLE_FOOTPRINT,
  UNSAVED_BEFORE_PUBLISH
} from './publish-copy'
import { lastPublishedEntity, rememberPublishedEntity } from './publish-identity'
import { deployDenial, readLocalFootprint } from './publish-preflight'

export type PublishPhase =
  | 'idle'
  | 'checking'
  | 'review'
  | 'building'
  | 'uploading'
  | 'success'
  | 'error'

// The one decision point: these scenes sit on the parcels we are about to
// occupy and publishing replaces them. `move` is the previewed way out — it is
// only written to scene.json once the creator confirms the preview.
export interface ConflictReview {
  kind: 'conflict'
  scenes: OccupyingScene[]
  mine: string[]
  move: Footprint | null
  moveNote: string | null
  working: boolean
}

// We couldn't read what the world holds. Publishing is still allowed: with
// --multi-scene the worst a publish can do is replace a scene on our own
// parcels, and a failed read buys no safety by blocking a bounded write.
export interface UnreadableReview {
  kind: 'unreadable'
}

export type PublishReview = ConflictReview | UnreadableReview

export interface PublishState {
  phase: PublishPhase
  dir: string | null
  world: string | null
  logs: string[]
  error: string | null
  jumpIn: string | null
  at: string | null // the base parcel this publish lands on, "x,y"
  total: number | null // scenes the world holds AFTER this publish; null = we can't say
  review: PublishReview | null
  signing: boolean // the hosting page is asking the creator to confirm the publish
  retry: boolean // publishing the same scene again could work
  cause: PublishCause | null // a failure the scene has to change for, when the shell named it
  shared: boolean // to a shared world: `world` stays null until the service names it
}

const IDLE: PublishState = {
  phase: 'idle',
  dir: null,
  world: null,
  logs: [],
  error: null,
  jumpIn: null,
  at: null,
  total: null,
  review: null,
  signing: false,
  retry: true,
  cause: null,
  shared: false
}
let publishStore: PublishState = IDLE
const publishListeners = new Set<() => void>()
function setPublishStore(patch: Partial<PublishState>): void {
  publishStore = { ...publishStore, ...patch }
  for (const l of publishListeners) l()
}

// ---- the running job ----

// The live job's token. Every async continuation checks `alive` before touching
// the store — a cancelled/replaced job must not stamp state over its successor.
interface JobToken {
  alive: boolean
}
let jobToken: JobToken | null = null
const LOG_CAP = 400

function finishPublish(patch: Partial<PublishState>): void {
  if (jobToken !== null) jobToken.alive = false
  jobToken = null
  setPublishStore(patch)
}

// ---- the attempt ----

// One publish attempt, from the first pre-flight request to the spawn. Every
// async continuation checks it: a cancelled attempt — or one replaced by a
// second Publish press — must not open a dialog or spawn over its successor.
interface Preflight {
  dir: string
  world: string
  own: string | null // the entity this folder published here last time, if we know it
  parcels: string[]
  base: string | null
  lease: string | null // null when we never got to read the world
  total: number | null // what the world will hold once this lands
}
let attempt = 0
let pending: Preflight | null = null

function abandon(): number {
  pending = null
  return ++attempt
}

function live(a: number): boolean {
  return a === attempt
}

function failAttempt(a: number, err: unknown): void {
  if (!live(a)) return
  finishPublish({ phase: 'error', error: err instanceof Error ? err.message : String(err), review: null })
}

// What the world will hold once this publish lands: what it holds now, minus the
// scenes we are about to stand on, plus ours. The count comes from the inventory
// the picker was rendered from, so the success sentence agrees with the sentence
// the creator read a moment earlier — reading the store back after publishing
// would report the count from BEFORE it, since the refresh has not landed yet.
function totalAfter(world: string, replacing: number): number | null {
  const c = worldSceneCount(world)
  return c.known ? Math.max(1, c.total - replacing + 1) : null
}

async function preflight(a: number, dir: string, world: string): Promise<void> {
  const wallet = getAccount()?.toLowerCase() ?? null
  const own = lastPublishedEntity(dir, world)
  const local = await readLocalFootprint(dir)
  if (!live(a)) return
  if (wallet !== null) {
    const denial = await deployDenial(world, wallet, local?.parcels ?? [])
    if (!live(a)) return
    if (denial !== null) {
      finishPublish({ phase: 'error', error: denial, review: null })
      return
    }
  }
  if (local === null) {
    // publishing would still replace whatever stands on the parcels in the file
    finishPublish({ phase: 'error', error: UNREADABLE_FOOTPRINT, review: null })
    return
  }
  let rows: OccupyingScene[]
  try {
    rows = await fetchScenesAt(worldsServer(), world, local.parcels)
  } catch {
    if (!live(a)) return
    pending = { dir, world, own, parcels: local.parcels, base: local.base, lease: null, total: null }
    setPublishStore({ phase: 'review', at: local.base, review: { kind: 'unreadable' } })
    return
  }
  if (!live(a)) return
  pending = {
    dir,
    world,
    own,
    parcels: local.parcels,
    base: local.base,
    lease: leaseOf(rows),
    total: totalAfter(world, rows.length)
  }
  const conflicts = conflictsFor(rows, own)
  if (conflicts.length === 0) {
    spawn(a)
    return
  }
  setPublishStore({
    phase: 'review',
    at: local.base,
    review: { kind: 'conflict', scenes: conflicts, mine: local.parcels, move: null, moveNote: null, working: false }
  })
}

// Publish `dir` to `world`. Nothing starts until the pre-flight answered:
// worst case it costs one request, best case it is the difference between an
// update and someone else's scene disappearing.
export function startPublish(dir: string, world: string): void {
  if (window.editorShell?.publishScene === undefined) return
  if (publishStore.phase === 'checking' || publishStore.phase === 'building' || publishStore.phase === 'uploading') return
  if (!canSign()) {
    setPublishStore({ ...IDLE, phase: 'error', error: SIGN_IN_TO_PUBLISH, dir, world })
    return
  }
  const name = world.toLowerCase()
  const a = abandon()
  setPublishStore({ ...IDLE, phase: 'checking', dir, world: name })
  void preflight(a, dir, name).catch((err: unknown) => failAttempt(a, err))
}

// Publish `dir` to a shared world. There is no pre-flight: the shell's service lends
// the zone, moves the scene into it and refuses to sign over anything that is not
// this wallet's, so nobody else's scene can be replaced.
export function startSharedPublish(dir: string): void {
  const publishShared = window.editorShell?.publishShared
  if (publishShared === undefined) return
  if (publishStore.phase === 'checking' || publishStore.phase === 'building' || publishStore.phase === 'uploading') return
  if (!canSign()) {
    setPublishStore({ ...IDLE, phase: 'error', error: SIGN_IN_TO_PUBLISH, dir })
    return
  }
  const a = abandon()
  // the save can take a moment: say so, and let the guard above refuse a second press
  setPublishStore({ ...IDLE, phase: 'checking', dir, shared: true })
  void saveBeforePublish()
    .then(() => {
      if (live(a)) publishInPage({ dir, world: null, base: null, total: null }, (onProgress) => publishShared(dir, onProgress))
    })
    .catch((err: unknown) => failAttempt(a, err))
}

// ---- the decisions ----

// Replace and publish / Publish anyway. The world is read once more first: a
// conflict takes time to read, and the sentence the creator agreed to has to
// still be true when they press it.
export function confirmPublish(): void {
  const p = pending
  if (p === null || publishStore.phase !== 'review') return
  const a = attempt
  setPublishStore({ phase: 'checking' })
  void (async () => {
    if (p.lease !== null) {
      // A failed re-read is not evidence that anything moved, and --multi-scene
      // bounds the write to the parcels they just agreed to replace.
      const rows = await fetchScenesAt(worldsServer(), p.world, p.parcels).catch(() => null)
      if (!live(a)) return
      if (rows !== null && leaseChanged(p.lease, leaseOf(rows))) {
        finishPublish({ phase: 'error', error: leaseChangedMessage(p.world), review: null })
        return
      }
    }
    spawn(a)
  })().catch((err: unknown) => failAttempt(a, err))
}

function patchReview(patch: Partial<ConflictReview>): void {
  const r = publishStore.review
  if (r === null || r.kind !== 'conflict') return
  setPublishStore({ review: { ...r, ...patch } })
}

// Where this exact footprint fits without standing on anyone. The creator's own
// scene is excluded from the occupied set — a republish must not be pushed off
// its own parcels.
//
// fetchWorldScenes never throws: a world it could not read comes back as an
// empty one with `sceneCount.known` false. Taking that at face value would let
// the search accept ring 0 — the parcels we are colliding on — and "move" the
// scene exactly where it already is, reopening the same dialog with nothing
// said. So the rows the dialog is showing seed the occupied set, and an unknown
// world is reported rather than searched.
export function previewMove(): void {
  const p = pending
  const r = publishStore.review
  const base = p?.base ?? null
  if (p === null || r === null || r.kind !== 'conflict' || base === null) return
  const a = attempt
  patchReview({ working: true, moveNote: null })
  void (async () => {
    const { scenes, sceneCount } = await fetchWorldScenes(p.world)
    if (!live(a)) return
    if (!sceneCount.known) {
      patchReview({ working: false, moveNote: moveUnreadableLine(p.world) })
      return
    }
    const occupied: string[] = r.scenes.flatMap((s) => s.parcels)
    for (const s of scenes) {
      if (p.own === null || s.entityId !== p.own) occupied.push(...s.parcels)
    }
    const to = nearestFreeFootprint(base, p.parcels, occupied)
    if (to === null) patchReview({ working: false, moveNote: MOVE_UNAVAILABLE })
    else patchReview({ working: false, move: to })
  })().catch((err: unknown) => failAttempt(a, err))
}

export function cancelMove(): void {
  patchReview({ move: null, moveNote: null })
}

// Write the new footprint to scene.json, then start the check over: the moved
// scene is a different scene as far as the world is concerned.
export function confirmMove(): void {
  const p = pending
  const r = publishStore.review
  const shell = window.editorShell
  const read = shell?.sceneSettings
  const save = shell?.saveSceneSettings
  if (p === null || r === null || r.kind !== 'conflict' || r.move === null || read === undefined || save === undefined) return
  const to = r.move
  const a = attempt
  patchReview({ working: true })
  void (async () => {
    const settings = await read(p.dir)
    if (!live(a)) return
    const err = await save(p.dir, { ...settings, parcels: to.parcels, base: to.base }, settings)
    if (!live(a)) return
    if (err !== null) {
      finishPublish({ phase: 'error', error: err, review: null })
      return
    }
    setPublishStore({ phase: 'checking', review: null, at: to.base })
    await preflight(a, p.dir, p.world)
  })().catch((err: unknown) => failAttempt(a, err))
}

// ---- the publish ----

// The shell does the whole job and answers once. A publish declined in the
// hosting page's own dialog is not a failure: it goes back to the picker.
function publishInPage(p: { dir: string; world: string | null; base: string | null; total: number | null }, publish: (onProgress: (progress: PublishProgress) => void) => Promise<ScenePublishResult>): void {
  const token: JobToken = { alive: true }
  jobToken = token
  setPublishStore({ ...IDLE, phase: 'building', dir: p.dir, world: p.world, at: p.base, shared: p.world === null })
  publish((progress) => {
    if (!token.alive) return
    const logs = progress.line === undefined ? publishStore.logs : [...publishStore.logs, progress.line].slice(-LOG_CAP)
    setPublishStore({ phase: progress.step === 'building' ? 'building' : 'uploading', signing: progress.step === 'signing', logs })
  })
    .then((result) => {
      if (!token.alive) return
      if (result.ok) {
        rememberPublishedEntity(p.dir, result.published.world, result.published.entityId)
        finishPublish({ phase: 'success', world: result.published.world, jumpIn: result.published.url, at: result.published.base ?? p.base, total: p.total, signing: false })
        refreshWorlds()
      } else if (result.reason === 'cancelled') {
        finishPublish({ ...IDLE })
      } else {
        const error = result.reason === 'not-signed-in' ? SIGN_IN_TO_PUBLISH : result.message
        finishPublish({ phase: 'error', error, signing: false, retry: result.retryable, cause: result.cause ?? null })
      }
    })
    .catch((err: unknown) => {
      if (!token.alive) return
      finishPublish({ phase: 'error', error: err instanceof Error ? err.message : String(err), signing: false })
    })
}

// An edit still in the autosave's debounce (or one whose write failed) is not on
// disk, and the build packs the scene from disk: it would publish without it (creator-hub#1512).
async function saveBeforePublish(): Promise<void> {
  if (!(await flushPendingSave()).ok) throw new Error(UNSAVED_BEFORE_PUBLISH)
}

function spawn(a: number): void {
  if (!live(a)) return
  void saveBeforePublish()
    .then(() => spawnSaved(a))
    .catch((err: unknown) => failAttempt(a, err))
}

function spawnSaved(a: number): void {
  if (!live(a)) return
  const p = pending
  const publishScene = window.editorShell?.publishScene
  if (p === null || publishScene === undefined) return
  publishInPage(p, (onProgress) => publishScene(p.dir, p.world, onProgress))
}

export function cancelPublish(): void {
  abandon()
  void window.editorShell?.publishStop?.()
  finishPublish({ phase: 'idle', error: null, jumpIn: null, review: null, signing: false })
}

// clear a finished (success/error) publish so the modal returns to the picker
export function resetPublish(): void {
  if (publishStore.phase === 'idle' || publishStore.phase === 'building' || publishStore.phase === 'uploading') return
  abandon()
  finishPublish({ ...IDLE })
}

// open Publish modals: with none showing the job, its outcome is said elsewhere
let watching = 0
export function watchPublish(): () => void {
  watching++
  return () => {
    watching--
  }
}
export const publishWatched = (): boolean => watching > 0

export function usePublish(): PublishState {
  return useSyncExternalStore(
    (l) => {
      publishListeners.add(l)
      return () => publishListeners.delete(l)
    },
    () => publishStore
  )
}
