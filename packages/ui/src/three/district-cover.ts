import { SEA_CLEARANCE, type DistrictPlan } from '../../../contract/src/district'
import { seededRandom, type Point3 } from './model-geometry'
import type { terrainField } from './model-terrain'

type Field = ReturnType<typeof terrainField>

export function gameClearance({ arrival, cameraTarget }: DistrictPlan, field: Field) {
  const bx = arrival.x - cameraTarget.x, bz = arrival.z - cameraTarget.z
  const length = Math.hypot(bx, bz) || 1
  return (x: number, z: number, room: number) => {
    if (Math.min(x, z, field.W - x, field.D - z) <= room) return false
    // Bevy's camera can sit 4.5 m behind the player over either shoulder.
    const dx = x - arrival.x, dz = z - arrival.z
    const behind = Math.min(4.5, Math.max(0, (dx * bx + dz * bz) / length)) / length
    if (Math.hypot(dx - behind * bx, dz - behind * bz) <= 1 + room) return false
    if (field.areas.some(a => field.distance(a, x, z) <= room) ||
        field.segments.some(s => field.along(x, z, s).d <= s.w / 2 + 0.75 + room)) return false
    const y = field.heightAt(x, z)
    if (field.edgeKind === 'sea' && y < field.seaLevel + Math.min(SEA_CLEARANCE, room)) return false
    // A crown can overhang a slope. The base needs solid ground beneath it.
    const r = Math.min(room, 0.6)
    const rise = r * 0.4
    return Math.abs(field.heightAt(x - r, z) - y) <= rise && Math.abs(field.heightAt(x + r, z) - y) <= rise &&
      Math.abs(field.heightAt(x, z - r) - y) <= rise && Math.abs(field.heightAt(x, z + r) - y) <= rise
  }
}

export function gameCanopy(plan: DistrictPlan, field: Field, count: number): Point3[] {
  const free = gameClearance(plan, field)
  const random = seededRandom(plan.spec.seed ^ 2203)
  const { arrival: start, cameraTarget: aim } = plan
  const yaw = Math.atan2(aim.x - start.x, aim.z - start.z)
  const dx = Math.sin(yaw), dz = Math.cos(yaw)
  const trees: Point3[] = []
  const plant = (x: number, z: number) => {
    const ahead = (x - start.x) * dx + (z - start.z) * dz
    if (ahead > 0 && ahead < 9 && Math.abs((x - start.x) * dz - (z - start.z) * dx) < 2.5) return false
    if (!free(x, z, 1.8) || trees.some(([tx, , tz]) => Math.hypot(x - tx, z - tz) < 3.6)) return false
    trees.push([x, field.heightAt(x, z), z])
    return true
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 12 && trees.length < count; i++) {
      const ahead = 3 + random() * 5, across = side * (4 + random() * 4)
      if (plant(start.x + dx * ahead + dz * across, start.z + dz * ahead - dx * across)) break
    }
  }
  for (let i = 0; i < count * 16 && trees.length < count; i++) {
    const choice = i < count * 12 ? random() : 1
    if (field.segments.length && choice < 0.45) {
      const s = field.segments[Math.floor(random() * field.segments.length)]
      const side = random() < 0.5 ? -1 : 1
      const p = field.verge(s, random(), side * (s.w / 2 + 2.6 + random() * 3))
      plant(p.x, p.z)
    } else if (trees.length && choice < 0.75) {
      const [x, , z] = trees[Math.floor(random() * trees.length)]
      const angle = random() * Math.PI * 2, distance = 3.7 + random() * 2.5
      plant(x + Math.cos(angle) * distance, z + Math.sin(angle) * distance)
    } else {
      plant(random() * field.W, random() * field.D)
    }
  }
  return trees
}

export function groundCover(plan: DistrictPlan, field: Field, order: number[], radii: number[], near: number, seed: number, trees: Point3[] = []) {
  const free = gameClearance(plan, field)
  const random = seededRandom(plan.spec.seed ^ 7717 ^ seed)
  const placed: { x: number; z: number; yaw: number; scale: number; variant: number }[] = []
  const pending = radii.map(() => 0)
  for (const i of order) pending[i]++
  let patch: { x: number; z: number; yaw: number; left: number; under: boolean; variant: number } | undefined
  const occupied = new Set<number>()
  const clusters = new Set<number>()
  let grove = 0, attempts = 0
  const understory = Math.floor(order.length / 3)
  for (let n = 0; n < order.length * 12 && placed.length < order.length; n++) {
    const next = order[placed.length]
    const fallback = pending[next] ? next : pending.findIndex(count => count > 0)
    let variant = fallback
    let x, z, yaw
    const anchor = !patch
    const tree = !patch && placed.length < understory && trees[grove]
    const scale = tree ? 1.45 + random() * 0.55 : patch ? 0.64 + random() * 0.41 : 0.94 + random() * 0.44
    if (tree) {
      yaw = random() * Math.PI * 2
      const radius = (attempts ? 0.3 : 0.65) + radii[variant] * scale
      x = tree[0] + Math.sin(yaw) * radius
      z = tree[2] + Math.cos(yaw) * radius
    } else if (patch) {
      if (random() < 0.55) variant = patch.variant
      const angle = patch.under ? patch.yaw + patch.left * 1.5 + random() : random() * Math.PI * 2
      const distance = 0.6 + random() * (patch.under ? 0.9 : 2.2)
      x = patch.x + Math.sin(angle) * distance
      z = patch.z + Math.cos(angle) * distance
      yaw = patch.yaw + random() - 0.5
      if (--patch.left === 0) patch = undefined
    } else if (random() < near) {
      if (field.segments.length && random() < 0.66) {
        const s = field.segments[Math.floor(random() * field.segments.length)]
        const side = random() < 0.5 ? -1 : 1
        const t = random()
        const point = field.verge(s, t, side * (s.w / 2 + 1.25 + random() ** 2 * 3.5))
        x = point.x
        z = point.z
        yaw = Math.atan2(side * (s.b.z - s.a.z), -side * (s.b.x - s.a.x))
        variant = field.areas.indexOf(t < 0.5 ? s.a : s.b) % radii.length
      } else {
        const k = Math.floor(random() * field.areas.length)
        const a = field.areas[k]
        const distance = a.radius + 0.6 + random() * 2.6
        yaw = random() * Math.PI * 2
        x = a.x + Math.sin(yaw) * distance
        z = a.z + Math.cos(yaw) * distance
        variant = k % radii.length
      }
    } else {
      x = random() * field.W
      z = random() * field.D
      yaw = random() * Math.PI * 2
    }
    if (!pending[variant]) variant = fallback
    const block = Math.floor(z / 4) * 1024 + Math.floor(x / 4)
    if (anchor && !tree && n < order.length * 4 && clusters.has(block)) continue
    const room = Math.max(0.25, radii[variant] * scale)
    const cell = Math.floor(z * 1.5) * 1024 + Math.floor(x * 1.5)
    const clear = !occupied.has(cell) && free(x, z, room) && field.pathAt(x, z) <= -room
    if (tree && (clear || ++attempts === 4)) {
      grove++
      attempts = 0
    }
    if (!clear) continue
    occupied.add(cell)
    pending[variant]--
    placed.push({ x, z, yaw: yaw + random() * 0.64 - 0.32, scale, variant })
    if (anchor) {
      clusters.add(block)
      patch = tree ? { x: tree[0], z: tree[2], yaw, variant, under: true, left: 3 }
        : { x, z, yaw, variant, under: false, left: 3 + Math.floor(random() * 6) }
    }
  }
  return placed
}
