function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function displayPlacement(scene: unknown, radius = 0, height = 0) {
  const spawns = object(scene) && Array.isArray(scene.spawnPoints) ? scene.spawnPoints.filter(object) : []
  const spawn = spawns.find((s) => s.default === true) ?? spawns[0]
  const origin = spawn?.position
  const target = spawn?.cameraTarget
  const settings = object(scene) && object(scene.scene) ? scene.scene : {}
  if (object(origin) && object(target) && typeof settings.base === 'string' && Array.isArray(settings.parcels)) {
    const [bx, bz] = settings.base.split(',').map(Number)
    const dx = Number(target.x) - Number(origin.x)
    const dz = Number(target.z) - Number(origin.z)
    const length = Math.hypot(dx, dz)
    const y = origin.y
    if (typeof y === 'number' && Number.isFinite(y) && length > 0) {
      const parcels = new Set(settings.parcels)
      const fits = (x: number, z: number) => {
        const minX = Math.floor((x - radius) / 16),
          maxX = Math.floor((x + radius) / 16)
        const minZ = Math.floor((z - radius) / 16),
          maxZ = Math.floor((z + radius) / 16)
        if (
          ![minX, maxX, minZ, maxZ].every(Number.isSafeInteger) ||
          (maxX - minX + 1) * (maxZ - minZ + 1) > parcels.size
        )
          return false
        for (let i = minX; i <= maxX; i++)
          for (let j = minZ; j <= maxZ; j++) {
            if (!parcels.has(`${bx + i},${bz + j}`)) return false
          }
        return true
      }
      const gap = radius + Math.max(1.6, height * 1.18, radius * 0.92)
      for (const forward of radius === 0 ? [2.5, 1.75] : [Math.max(2.5, gap), radius + 1.6])
        for (const offset of [-1.2, 1.2]) {
          const x = Number(origin.x) + (forward * dx + offset * dz) / length
          const z = Number(origin.z) + (forward * dz - offset * dx) / length
          if (!fits(x, z)) continue
          const half = Math.atan2(x - Number(origin.x), z - Number(origin.z)) / 2
          return { position: { x, y, z }, rotation: { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) } }
        }
    }
  }
  throw Error('No usable starting view. Specify an explicit at:[x,y,z].')
}

type Point = { x: number; y: number; z: number }
export function fitDisplay(scene: unknown, transform: unknown, bounds: { min: Point; max: Point }) {
  const { min, max } = bounds
  const radius = Math.hypot(Math.max(Math.abs(min.x), Math.abs(max.x)), Math.max(Math.abs(min.z), Math.abs(max.z)))
  if (radius <= 0.9 && max.y <= 1.4) return
  if (
    !object(transform) ||
    !object(transform.position) ||
    !object(transform.rotation) ||
    Number(transform.parent ?? 0) !== 0
  )
    return
  const expected = displayPlacement(scene)
  const same = (v: Record<string, unknown>, before: Record<string, number>) =>
    Object.entries(before).every(([key, n]) => Math.abs(Number(v[key]) - n) < 0.001)
  if (!same(transform.position, expected.position) || !same(transform.rotation, expected.rotation)) return
  if (transform.scale !== undefined && (!object(transform.scale) || !same(transform.scale, { x: 1, y: 1, z: 1 })))
    return
  return displayPlacement(scene, radius, max.y)
}
