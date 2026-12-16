function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function displayPlacement(scene: unknown, radius = 0, height = 0, side = 1.2) {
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
        for (const offset of [-side, side]) {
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
export function fitDisplay(scene: unknown, transform: unknown, bounds: { min: Point; max: Point }, showcase = false):
  (ReturnType<typeof displayPlacement> & { scale?: Point }) | undefined {
  const { min, max } = bounds
  const radius = Math.hypot(Math.max(Math.abs(min.x), Math.abs(max.x)), Math.max(Math.abs(min.z), Math.abs(max.z)))
  const small = radius <= 0.9 && max.y <= 1.4
  if (small && !showcase) return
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
  if (small) {
    const span = Math.max(max.x - min.x, max.y - min.y, max.z - min.z)
    if (!(span > 0) || Math.abs(min.y) > 0.1 * span) return
    const factor = Math.floor(100 * Math.min(8, 1.65 / span, 1.1 / radius)) / 100
    if (!(factor > 1)) return
    const view = displayPlacement(scene, radius * factor, (max.y - min.y) * factor, Math.max(1.2, radius * factor + 0.85))
    return { ...view, position: { ...view.position, y: view.position.y - min.y * factor },
      scale: { x: factor, y: factor, z: factor } }
  }
  return displayPlacement(scene, radius, max.y)
}
