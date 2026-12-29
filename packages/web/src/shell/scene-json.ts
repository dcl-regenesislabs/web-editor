// Reading and merge-writing a project's scene.json and main.composite.
import { ASSISTANT_MAX_FILE_BYTES, MAX_FIT_PARCELS, alignCompositeMetadata, type SceneSettings, type SpawnPointSetting } from '@dcl-editor/contract'
import { terrainHeight } from './terrain-height'
import { BIDI } from '../store/project-store'
import type { AssistantSceneSettings } from '@ui/ai/scene'

export const IMG_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp'
}

type Axis = number | number[]
interface RawSpawnPoint {
  name?: string
  default?: boolean
  position?: { x?: Axis; y?: Axis; z?: Axis }
  cameraTarget?: { x?: Axis; y?: Axis; z?: Axis }
}

// scene.json as parsed: everything optional, everything else preserved
export interface RawSceneJson {
  display?: { title?: string; description?: string; navmapThumbnail?: string; [k: string]: unknown }
  contact?: { name?: string; email?: string; [k: string]: unknown }
  scene?: { parcels?: string[]; base?: string; [k: string]: unknown }
  spawnPoints?: RawSpawnPoint[]
  worldConfiguration?: { name?: string; [k: string]: unknown }
  [k: string]: unknown
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

function keepStrings(value: unknown, keys: string[]): void {
  if (isObject(value)) for (const key of keys) if (typeof value[key] !== 'string') delete value[key]
}

// Drops the fields RawSceneJson types that hold another type; the callers read them as typed.
function dropMistyped(json: Record<string, unknown>): RawSceneJson {
  for (const key of ['display', 'contact', 'scene', 'worldConfiguration']) if (!isObject(json[key])) delete json[key]
  keepStrings(json.display, ['title', 'description', 'navmapThumbnail'])
  keepStrings(json.contact, ['name', 'email'])
  keepStrings(json.worldConfiguration, ['name'])
  keepStrings(json.scene, ['base'])
  if (isObject(json.scene)) {
    if (Array.isArray(json.scene.parcels)) json.scene.parcels = json.scene.parcels.filter((parcel) => typeof parcel === 'string')
    else delete json.scene.parcels
  }
  if (Array.isArray(json.spawnPoints)) {
    json.spawnPoints = json.spawnPoints.filter(isObject)
    for (const point of json.spawnPoints as Record<string, unknown>[]) {
      keepStrings(point, ['name'])
      for (const key of ['position', 'cameraTarget']) if (!isObject(point[key])) delete point[key]
    }
  } else delete json.spawnPoints
  return json
}

// Any JSON object file of a project; null when missing or not an object.
export function parseSceneJson(bytes: Uint8Array | undefined): RawSceneJson | null {
  if (bytes === undefined) return null
  try {
    const json: unknown = JSON.parse(new TextDecoder().decode(bytes))
    return isObject(json) ? dropMistyped(json) : null
  } catch {
    return null
  }
}

export const sceneJsonBytes = (raw: RawSceneJson): Uint8Array => new TextEncoder().encode(JSON.stringify(raw, null, 2) + '\n')

export function previewLayout(raw: RawSceneJson | null) {
  // Bevy chooses the surrounding landscape once per realm.
  return JSON.stringify([raw?.scene?.parcels, raw?.scene?.base, raw?.landscapeTerrain !== false])
}

export function extensionOf(path: string): string {
  const dot = path.lastIndexOf('.')
  return dot === -1 ? '' : path.slice(dot).toLowerCase()
}

export function imageDataUrl(path: string, bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return `data:${IMG_MIME[extensionOf(path)] ?? 'image/png'};base64,${btoa(binary)}`
}

// an axis range [min,max] becomes its midpoint: the editor edits one spot
function axis(v: Axis | undefined): number {
  if (Array.isArray(v)) return v.length === 0 ? 0 : (Math.min(...v) + Math.max(...v)) / 2
  return typeof v === 'number' ? v : 0
}

export function extractSettings(raw: RawSceneJson): Omit<SceneSettings, 'thumbnail'> {
  return {
    title: raw.display?.title ?? '',
    description: raw.display?.description ?? '',
    thumbnailPath: raw.display?.navmapThumbnail ?? null,
    contactName: raw.contact?.name ?? '',
    contactEmail: raw.contact?.email ?? '',
    parcels: Array.isArray(raw.scene?.parcels) ? [...raw.scene.parcels] : [],
    base: raw.scene?.base ?? '',
    spawnPoints: (raw.spawnPoints ?? []).map((p, i) => ({
      name: p.name ?? `Spawn Point ${i + 1}`,
      default: p.default === true,
      position: { x: axis(p.position?.x), y: axis(p.position?.y), z: axis(p.position?.z) },
      ...(p.cameraTarget !== undefined
        ? { cameraTarget: { x: axis(p.cameraTarget.x), y: axis(p.cameraTarget.y), z: axis(p.cameraTarget.z) } }
        : {})
    }))
  }
}

const PARCEL_RE = /^-?\d+,-?\d+$/

function validateSettings(s: SceneSettings): string | null {
  if (s.title.trim() === '') return 'The scene needs a name'
  if (s.parcels.length === 0) return 'The scene needs at least one parcel'
  const bad = s.parcels.find((p) => !PARCEL_RE.test(p))
  if (bad !== undefined) return `"${bad}" is not a valid parcel — use "x,y"`
  if (new Set(s.parcels).size !== s.parcels.length) return 'Duplicate parcels'
  if (!s.parcels.includes(s.base)) return 'The base parcel must be one of the scene’s parcels'
  for (const sp of s.spawnPoints) {
    if (sp.name.trim() === '') return 'Every spawn point needs a name'
    for (const v of [sp.position.x, sp.position.y, sp.position.z]) {
      if (!Number.isFinite(v)) return `Spawn point "${sp.name}" has an invalid position`
    }
    if (sp.cameraTarget !== undefined) {
      for (const v of [sp.cameraTarget.x, sp.cameraTarget.y, sp.cameraTarget.z]) {
        if (!Number.isFinite(v)) return `Spawn point "${sp.name}" has an invalid camera target`
      }
    }
  }
  return null
}

// The spawn points that stand on none of the scene's parcels. A position is relative to the base, so `from` (the
// parcels between the two) stays the same when the whole scene moves.
function spawnsOutside(raw: RawSceneJson): Array<{ name: string; parcel: string; from: string }> {
  const { parcels, base, spawnPoints } = extractSettings(raw)
  const [bx, by] = (base || (parcels[0] ?? '0,0')).split(',').map(Number)
  const land = new Set(parcels.map((p) => p.split(',').map(Number).join(',')))
  return spawnPoints.map(({ name, position }) => {
    const [x, y] = [Math.floor(position.x / 16), Math.floor(position.z / 16)]
    return { name, parcel: `${bx + x},${by + y}`, from: `${x},${y}` }
  }).filter((p) => land.size > 0 && !land.has(p.parcel))
}

// Why `next` cannot be written over `was`: a spawn point it leaves outside the scene. Players would arrive off the
// scene, and the editor finds the scene to edit by where the player stands. One that was outside already does not
// hold back a change to something else.
function strandedSpawn(next: RawSceneJson, was: RawSceneJson): string | null {
  const key = (p: { name: string; from: string }): string => `${p.name}@${p.from}`
  const before = new Set(spawnsOutside(was).map(key))
  const out = spawnsOutside(next).find((p) => !before.has(key(p)))
  return out === undefined ? null : `Spawn point "${out.name}" stands on parcel ${out.parcel}, which is not one of the scene’s parcels`
}

type SavedSettings = Omit<SceneSettings, 'thumbnail'>

// What a save writes: the creator's edits since the dialog loaded `loaded`, over what the file holds now. The
// assistant can rename the scene, grow its land and move its spawn while the dialog is open, and a save of the
// dialog's older copy of those would undo them. Parcels and base are one choice, and a spawn goes with the land it
// was placed on: its position is relative to the base, so on other land it can stand outside the scene.
function mergeSettings(current: SavedSettings, edited: SavedSettings, loaded: SavedSettings): SavedSettings {
  const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
  const pick = <K extends keyof SavedSettings>(key: K): SavedSettings[K] => (same(edited[key], loaded[key]) ? current[key] : edited[key])
  const spawnEdited = !same(edited.spawnPoints, loaded.spawnPoints)
  const landEdited = !same([edited.parcels, edited.base], [loaded.parcels, loaded.base])
  const land = landEdited || (spawnEdited && !holds(current, loaded)) ? edited : current
  const spawns = spawnEdited || (land === edited && !holds(edited, current)) ? edited : current
  return {
    title: pick('title'), description: pick('description'), thumbnailPath: pick('thumbnailPath'),
    contactName: pick('contactName'), contactEmail: pick('contactEmail'),
    parcels: land.parcels, base: land.base, spawnPoints: spawns.spawnPoints
  }
}

// whether a spawn placed on `from` stands in the same place on `land`
function holds(land: SavedSettings, from: SavedSettings): boolean {
  const parcels = new Set(land.parcels)
  return land.base === from.base && from.parcels.every((p) => parcels.has(p))
}

// Keeps every field the editor does not model. `raw` is not mutated. With `loaded`, what the dialog opened with,
// only what the creator changed since is written.
export function applySettings(raw: RawSceneJson, edited: SavedSettings, loaded?: SavedSettings): RawSceneJson {
  const s = loaded === undefined ? edited : mergeSettings(extractSettings(raw), edited, loaded)
  const spawnPoints = s.spawnPoints.map((p: SpawnPointSetting) => ({
    name: p.name.trim(),
    default: p.default,
    position: { x: p.position.x, y: p.position.y, z: p.position.z },
    ...(p.cameraTarget !== undefined ? { cameraTarget: { ...p.cameraTarget } } : {})
  }))
  return {
    ...raw,
    display: {
      ...(raw.display ?? {}),
      title: s.title.trim(),
      description: s.description.trim(),
      ...(s.thumbnailPath !== null ? { navmapThumbnail: s.thumbnailPath } : {})
    },
    contact: { ...(raw.contact ?? {}), name: s.contactName.trim(), email: s.contactEmail.trim() },
    scene: { ...(raw.scene ?? {}), parcels: [...s.parcels], base: s.base },
    spawnPoints
  }
}

// applySettings where the dialog's save is one the scene can hold; else `raw` as it is, and `refuse` hears why.
export function saveSettings(raw: RawSceneJson, edited: SceneSettings, loaded: SceneSettings | undefined, refuse: (problem: string) => void): RawSceneJson {
  const next = applySettings(raw, edited, loaded)
  const problem = validateSettings(edited) ?? strandedSpawn(next, raw)
  if (problem === null) return next
  refuse(problem)
  return raw
}

// Where Stop puts the player back, in world space ("x,y,z"): the authored spawn
// point, else the centre of the base parcel. Empty when there is no usable base.
export function spawnWorldPosition(raw: RawSceneJson): string {
  const [px, py] = (raw.scene?.base ?? '0,0').split(',').map((n) => parseInt(n, 10))
  if (!Number.isFinite(px) || !Number.isFinite(py)) return ''
  const point = raw.spawnPoints?.find((p) => p.default) ?? raw.spawnPoints?.[0]
  if (point?.position === undefined) return `${px * 16 + 8},0,${py * 16 + 8}`
  const { x, y, z } = point.position
  return `${px * 16 + axis(x)},${axis(y)},${py * 16 + axis(z)}`
}

export const COMPOSITE_CANDIDATES = ['assets/scene/main.composite', 'main.composite', 'assets/main.composite']

// scene.json is the source of truth: the composite's copy of its metadata (inspector::SceneMetadata),
// which the Creator Hub and the desktop editor write back over scene.json, made to match it.
// The files to write: none when there is nothing to change.
// `read` gives a project file's bytes, or undefined when it has none.
export async function compositeFixes(sceneJson: Uint8Array | undefined, read: (path: string) => Promise<Uint8Array | undefined> | Uint8Array | undefined): Promise<Array<[string, Uint8Array]>> {
  const scene = parseSceneJson(sceneJson)
  if (scene === null) return []
  for (const path of COMPOSITE_CANDIDATES) {
    const composite = await read(path)
    if (composite === undefined) continue
    const aligned = alignCompositeMetadata(new TextDecoder().decode(composite), scene)
    return aligned === null ? [] : [[path, new TextEncoder().encode(aligned)]]
  }
  return []
}

// The entities authored into a main.composite, from its text.
export function compositeEntityIds(text: string): number[] {
  let doc: { components?: Array<{ name?: string; data?: Record<string, unknown> }> }
  try {
    doc = JSON.parse(text)
  } catch {
    return []
  }
  const ids = new Set<number>()
  for (const c of doc.components ?? []) {
    // composite::root is the container itself, not scene content
    if (c?.name === 'composite::root') continue
    for (const key of Object.keys(c?.data ?? {})) {
      const n = Number(key)
      // entity 0 is the scene root and carries only editor metadata
      if (Number.isFinite(n) && n > 0) ids.add(n)
    }
  }
  return [...ids].sort((a, b) => a - b)
}

// what the assistant may change in scene.json: never the title or anything published as identity
export const ASSISTANT_PERMISSIONS = [
  'ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE',
  'ALLOW_TO_TRIGGER_AVATAR_EMOTE',
  'OPEN_EXTERNAL_LINK',
  'USE_WEB3_API',
  'USE_FETCH',
  'USE_WEBSOCKET'
]


const MAX_ASSISTANT_TITLE = 100

function parcelSpan(start: unknown, length: unknown, base: number): [number, number] {
  if (typeof start !== 'number' || !Number.isFinite(start) || typeof length !== 'number' || !Number.isFinite(length) || length <= 0) {
    throw new Error('fitArea needs positive width and depth and finite x and z in metres')
  }
  const end = start + length
  if (!Number.isFinite(end) || end <= start) throw new Error('fitArea extends beyond representable scene metres')
  // Include the cell at start and exclude the cell starting exactly at end.
  const first = base + (Math.trunc(start / 16) - (start % 16 < 0 ? 1 : 0))
  const last = base + (Math.trunc(end / 16) - (end % 16 <= 0 ? 1 : 0))
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || last < first) throw new Error('fitArea extends beyond representable parcel coordinates')
  return [first, last]
}

function fitParcels(area: unknown, base: string, existing: string[]): string[] {
  if (typeof area !== 'object' || area === null || Array.isArray(area)) throw new Error('fitArea needs {width,depth,x?,z?} in metres')
  const { width, depth, x = 0, z = 0 } = area as Record<string, unknown>
  const [baseX, baseZ] = base.split(',').map(Number)
  const [left, right] = parcelSpan(x, width, baseX)
  const [bottom, top] = parcelSpan(z, depth, baseZ)
  const tooLarge = (parcels: number) => new Error(`fitArea needs ${parcels} parcels, over the ${MAX_FIT_PARCELS} the assistant can grow a scene to. ` +
    'Publishing needs LAND or a World that covers every parcel. Plan a smaller footprint.')
  const cells = (right - left + 1) * (top - bottom + 1)
  // before enumerating them; a larger layout the creator already has may still be fitted inside
  if (cells > Math.max(MAX_FIT_PARCELS, existing.length)) throw tooLarge(cells)
  const union = new Set(existing)
  for (let pz = bottom; pz <= top; pz++) {
    for (let px = left; px <= right; px++) union.add(`${px},${pz}`)
  }
  if (union.size > MAX_FIT_PARCELS && union.size > existing.length) throw tooLarge(union.size)
  return [...union]
}

// one piece: every parcel reachable from the first through shared edges
function connected(parcels: string[]): boolean {
  const all = new Set(parcels)
  const seen = new Set([parcels[0]])
  const queue = [parcels[0]]
  while (queue.length > 0) {
    const [x, y] = queue.pop()!.split(',').map(Number)
    for (const next of [`${x + 1},${y}`, `${x - 1},${y}`, `${x},${y + 1}`, `${x},${y - 1}`]) {
      if (all.has(next) && !seen.has(next)) { seen.add(next); queue.push(next) }
    }
  }
  return seen.size === all.size
}

function point(v: unknown): { x: number; y: number; z: number } | null {
  if (typeof v !== 'object' || v === null) return null
  const { x, y, z } = v as Record<string, unknown>
  return [x, y, z].every((n) => typeof n === 'number' && Number.isFinite(n)) ? { x: x as number, y: y as number, z: z as number } : null
}

// whether a request lays out the scene's land, which a guest's shared world bounds
export const laysOutLand = (s: AssistantSceneSettings): boolean => s.parcels !== undefined || s.base !== undefined || s.fitArea !== undefined

// the parcels a layout spans each way
function span(parcels: string[]): [number, number] {
  const points = parcels.map((p) => p.split(',').map(Number))
  const across = (axis: 0 | 1): number => (points.length === 0 ? 0 : Math.max(...points.map((p) => p[axis])) - Math.min(...points.map((p) => p[axis])) + 1)
  return [across(0), across(1)]
}

// Adds permissions, replaces the title, the spawn points, the parcels and the thumbnail; throws on anything it would not write.
// `sharedSide` is the side, in parcels, of the square a shared world gives a scene, for a creator who can publish
// nowhere else (a guest): a layout the assistant grew past it could not be published. One the creator made larger stays.
export function applyAssistantSettings(raw: RawSceneJson, s: AssistantSceneSettings, files?: ReadonlyMap<string, Uint8Array>, sharedSide?: number): RawSceneJson {
  const next: RawSceneJson = { ...raw }
  if (s.landscapeTerrain !== undefined) {
    if (typeof s.landscapeTerrain !== 'boolean') throw new Error('landscapeTerrain must be a boolean')
    next.landscapeTerrain = s.landscapeTerrain
  }
  if (s.title !== undefined) {
    // the service refuses control characters and bidi controls in a name
    const title = typeof s.title === 'string' ? s.title.replace(/[\x00-\x1f\x7f]/g, '').replace(new RegExp(BIDI.source, 'g'), '').trim() : ''
    if (title === '' || title.length > MAX_ASSISTANT_TITLE) throw new Error(`title must be a name of 1–${MAX_ASSISTANT_TITLE} characters`)
    if (title !== raw.display?.title) next.display = { ...(raw.display ?? {}), title }
  }
  if (s.thumbnailPath !== undefined) {
    if (typeof s.thumbnailPath !== 'string' || !/^assets\/images\/[\w-]+\.(jpg|png)$/.test(s.thumbnailPath)) throw new Error('thumbnailPath must be an image under assets/images/')
    next.display = { ...(next.display ?? {}), navmapThumbnail: s.thumbnailPath }
  }
  if (s.permissions !== undefined) {
    if (!Array.isArray(s.permissions) || s.permissions.some((p) => typeof p !== 'string' || !ASSISTANT_PERMISSIONS.includes(p))) {
      throw new Error(`permissions must be some of: ${ASSISTANT_PERMISSIONS.join(', ')}`)
    }
    const current = Array.isArray(raw.requiredPermissions) ? (raw.requiredPermissions as unknown[]).filter((p) => typeof p === 'string') : []
    next.requiredPermissions = [...new Set([...current, ...(s.permissions as string[])])]
  }
  if (laysOutLand(s)) {
    if (s.fitArea !== undefined && (s.parcels !== undefined || s.base !== undefined)) throw new Error('Use fitArea separately from parcels or base')
    const current = raw.scene ?? {}
    const parcels = s.parcels ?? current.parcels
    if (!Array.isArray(parcels) || parcels.length === 0 ||
      parcels.some((p) => typeof p !== 'string' || !PARCEL_RE.test(p))) {
      throw new Error('parcels must be a nonempty list of "x,y" coordinates')
    }
    const list = (parcels as string[]).map((p) => {
      const coords = p.split(',').map(Number)
      if (!coords.every(Number.isSafeInteger)) throw new Error('Parcel coordinates must be safe integers')
      return coords.join(',')
    })
    if (new Set(list).size !== list.length) throw new Error('parcels has duplicates')
    let layout = list
    if (s.fitArea !== undefined) {
      if (typeof current.base !== 'string' || !parcels.includes(current.base)) throw new Error('fitArea needs an existing base in the parcel layout')
      layout = fitParcels(s.fitArea, current.base, list)
      if (layout.length !== list.length) next.scene = { ...current, parcels: [...parcels, ...layout.slice(list.length)] }
    } else {
      const base = s.base ?? (typeof current.base === 'string' && list.includes(current.base) ? current.base : list[0])
      if (typeof base !== 'string' || !list.includes(base)) throw new Error('base must be one of the parcels')
      next.scene = { ...current, parcels: list, base }
    }
    if (!connected(layout)) throw new Error('parcels must form one connected area: each one shares an edge with another')
    if (sharedSide !== undefined && next.scene !== raw.scene) {
      const [width, depth] = span(layout)
      const [hadWidth, hadDepth] = span(Array.isArray(current.parcels) ? current.parcels.filter((p) => PARCEL_RE.test(p)) : [])
      if (width > Math.max(sharedSide, hadWidth) || depth > Math.max(sharedSide, hadDepth)) {
        throw new Error(`The layout would span ${width}×${depth} parcels, and a guest's scene is published in a shared world, where it fits in ` +
          `${sharedSide}×${sharedSide} (${sharedSide * 16} × ${sharedSide * 16} m). Plan a footprint within that.`)
      }
    }
  }
  if (s.spawnPoints !== undefined) {
    if (!Array.isArray(s.spawnPoints) || s.spawnPoints.length > 16) throw new Error('spawnPoints must be a list of up to 16 points')
    const path = files && COMPOSITE_CANDIDATES.find(p => files.has(p))
    const height = files && path ? terrainHeight(files, parseSceneJson(files.get(path))?.components) : undefined
    next.spawnPoints = s.spawnPoints.map((p: unknown, i) => {
      const o = typeof p === 'object' && p !== null ? (p as Record<string, unknown>) : {}
      const position = point(o.position)
      if (position === null) throw new Error(`spawn point ${i + 1} needs a position {x,y,z} in scene metres`)
      const ground = height?.(position)
      if (ground !== undefined && position.y < ground) position.y = (Math.ceil(ground * 100) + 10) / 100
      const cameraTarget = o.cameraTarget === undefined ? undefined : point(o.cameraTarget)
      if (cameraTarget === null) throw new Error(`spawn point ${i + 1} has an invalid cameraTarget`)
      return {
        name: typeof o.name === 'string' && o.name.trim() !== '' ? o.name.trim().slice(0, 100) : `Spawn Point ${i + 1}`,
        default: o.default === true || (i === 0 && !(s.spawnPoints as unknown[]).some((q) => (q as Record<string, unknown> | null)?.default === true)),
        position,
        ...(cameraTarget !== undefined ? { cameraTarget } : {})
      }
    })
  }
  const stranded = strandedSpawn(next, raw)
  if (stranded !== null) throw new Error(`${stranded}. Positions are metres from the base parcel's corner. Put it on the scene's land, or change land and spawn point in one request.`)
  if (next.scene !== raw.scene && sceneJsonBytes(next).byteLength > ASSISTANT_MAX_FILE_BYTES) {
    throw new Error('The new parcel layout would make scene.json too large for the assistant to read.')
  }
  return Object.keys(next).every(key => next[key] === raw[key]) ? raw : next
}
