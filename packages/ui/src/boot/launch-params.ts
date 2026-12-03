// Where the editor was launched at: the scene's realm/system-scene URLs, its base
// parcel and its authored spawn point.
//
// These arrive from the shell (ServersReady) and are handed to <Editor params=…>,
// which registers them here: the hosting page's own URL does not carry them.
let launchParams: URLSearchParams | null = null

export function setLaunchParams(params: URLSearchParams): void {
  launchParams = params
}

// in place: the Editor's own params object is the one boot reads again on Stop
export function patchLaunchParams(patch: Record<string, string>): void {
  launchParams ??= new URLSearchParams(window.location.search)
  for (const [name, value] of Object.entries(patch)) launchParams.set(name, value)
}

export function clearLaunchParams(): void {
  launchParams = null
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
