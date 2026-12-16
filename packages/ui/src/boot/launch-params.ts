// Where the editor was launched at: the scene's realm/system-scene URLs, its base
// parcel and its authored spawn point.
//
// These arrive from the shell (ServersReady) and are handed to <Editor params=…>,
// which registers them here: the hosting page's own URL does not carry them.
let launchParams: URLSearchParams | null = null
let pendingSpawn = false

export function setLaunchParams(params: URLSearchParams): void {
  launchParams = params
  pendingSpawn = spawnMove()?.length === 6
}

// in place: the Editor's own params object is the one boot reads again on Stop
export function patchLaunchParams(patch: Record<string, string>): void {
  if ('spawn' in patch || 'spawnPoints' in patch) pendingSpawn = true
  launchParams ??= new URLSearchParams(window.location.search)
  for (const [name, value] of Object.entries(patch)) launchParams.set(name, value)
}

export function clearLaunchParams(): void {
  launchParams = null
  pendingSpawn = false
}

export function launchParam(name: string): string | null {
  return (launchParams ?? new URLSearchParams(window.location.search)).get(name)
}

const PARCEL_SIZE = 16

function baseParcel(): { x: number; y: number } {
  const [px, py] = (launchParam('position') ?? '0,0').split(',').map(Number)
  return { x: px || 0, y: py || 0 }
}

// The corner of the base parcel: the origin scene-local coordinates are measured
// from, so adding it converts scene-local to DCL world space.
export function baseParcelCorner(): { x: number; z: number } {
  const p = baseParcel()
  return { x: p.x * PARCEL_SIZE, z: p.y * PARCEL_SIZE }
}

// The centre of the base parcel, at ground level, in DCL world space.
export function baseParcelCentre(): { x: number; y: number; z: number } {
  const c = baseParcelCorner()
  return { x: c.x + PARCEL_SIZE / 2, y: 0, z: c.z + PARCEL_SIZE / 2 }
}

export function takeSpawnMove(restart = false) {
  if (!pendingSpawn && !restart) return
  pendingSpawn = false
  return spawnMove()
}

// The shell resolves the spawn in world space but keeps targets relative to the base parcel.
export function spawnMove(): number[] | undefined {
  const axes = launchParam('spawn')?.split(',')
  if (axes?.length !== 3 || axes.some(axis => !axis.trim())) return
  const spawn = axes.map(Number)
  if (!spawn.every(Number.isFinite)) return
  try {
    const points: unknown = JSON.parse(launchParam('spawnPoints') ?? '[]')
    if (!Array.isArray(points)) return spawn
    const point: unknown = points.find(p => p?.default === true) ?? points[0]
    if (!point || typeof point !== 'object' || !('cameraTarget' in point)) return spawn
    const aim = point.cameraTarget
    if (!aim || typeof aim !== 'object' || !('x' in aim && 'y' in aim && 'z' in aim)) return spawn
    const { x, y, z } = aim
    if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') return spawn
    const base = baseParcelCorner()
    const target = [x + base.x, y, z + base.z]
    if (target.every(Number.isFinite) && (target[0] !== spawn[0] || target[2] !== spawn[2])) return [...spawn, ...target]
  } catch {
    return spawn
  }
  return spawn
}
