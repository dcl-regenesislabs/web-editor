import * as T from 'three'
import { districtSample, type DistrictPlan } from '@dcl-editor/contract'
import { seededRandom } from './model-geometry'

function nearRoute(plan: DistrictPlan, x: number, z: number, r: number) {
  for (const [i, a] of plan.route.entries()) {
    if (Math.hypot(a.x - x, a.z - z) < a.radius + r) return true
    const b = plan.route[i + 1]
    if (!b) break
    const dx = b.x - a.x,
      dz = b.z - a.z
    const t = T.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz), 0, 1)
    if (Math.hypot(a.x + t * dx - x, a.z + t * dz - z) < plan.pathWidth / 2 + r) return true
  }
  return false
}

export function plantBorder(root: T.Group, plan: DistrictPlan, height: (x: number, z: number) => number) {
  const { spec, route, pond, lots } = plan
  const { border, seed, density, width, depth } = spec
  const rng = seededRandom(seed + 739)
  const fan = border === 'fans',
    gem = border === 'crystals'
  const stem = new T.MeshStandardMaterial({
    color: fan || gem ? spec.trim : spec.theme === 'autumn' ? '#766633' : '#425e32'
  })
  const colors = [spec.tile, spec.light, spec.metal].map(
    (color, i) =>
      new T.MeshStandardMaterial({
        color: border === 'ferns' ? ['#619846', '#98b44d', '#3e7e53'][i] : color,
        roughness: gem ? 0.2 : 0.71,
        metalness: gem ? 0.27 : 0,
        ...(fan || gem ? { emissive: color, emissiveIntensity: i === 1 ? 0.8 : 0.16 } : {})
      })
  )
  const orb = new T.SphereGeometry(1, 6, 4)
  const taper = new T.CylinderGeometry(0.45, 1, 1, 5).translate(0, 0.5, 0)
  const tip = new T.ConeGeometry(1, 1, 5).translate(0, 0.5, 0)
  const stop = route[3].z
  const count = Math.round((stop - route[0].z + 6) * density * (fan || gem ? 1.4 : 3.8))
  for (let i = 0; i < Math.min(count, 175); i++) {
    const z = route[0].z - 2 + (stop - route[0].z + 2) * rng()
    const x = districtSample(route, z).x + (i % 2 ? 1 : -1) * (plan.pathWidth * 0.5 + 0.5 + 5 * rng() ** 2)
    const size = (0.65 + rng() * 0.8) * (fan || gem ? 1 : 0.48)
    const r = size * 0.73
    if (x < r || x > width - r || z < r || z > depth - r || nearRoute(plan, x, z, r)) continue
    if (pond && Math.hypot(x - pond.x, z - pond.z) < pond.radius + r) continue
    if (
      lots.some(
        (l) =>
          Math.abs(x - l.x) < (l.yaw ? l.depth : l.width) / 2 + 1 + r &&
          Math.abs(z - l.z) < (l.yaw ? l.width : l.depth) / 2 + 1 + r
      )
    )
      continue
    const tuft = new T.Group()
    tuft.position.set(x, height(x, z) - 0.045, z)
    tuft.rotation.y = fan ? Math.sin(i) * 0.6 : rng() * 6.28
    tuft.scale.setScalar(size)
    root.add(tuft)
    const color = colors[i % colors.length]
    function piece(
      parent: T.Object3D,
      geo: T.BufferGeometry,
      material: T.Material,
      x: number,
      y: number,
      w: number,
      h: number,
      d = w
    ) {
      const m = new T.Mesh(geo, material)
      m.position.set(x, y, 0)
      m.scale.set(w, h, d)
      parent.add(m)
      return m
    }
    for (let j = 0; j < 7; j++) {
      const arm = new T.Group()
      const h = (0.51 + 0.54 * rng()) * (1 - 0.06 * Math.abs(j - 3))
      arm.rotation.order = 'YXZ'
      arm.rotation.y = fan ? rng() * 0.25 : j * 2.4
      arm.rotation.z = fan ? (j - 3) * 0.27 : (j + 1) * 0.12
      tuft.add(arm)
      if (gem) {
        piece(arm, taper, j % 2 ? stem : color, 0, 0, 0.105, h)
        piece(arm, tip, color, 0, h, 0.047, 0.16)
      } else if (fan) {
        piece(arm, taper, color, 0, 0, 0.045, h)
        for (const sign of [-1, 1]) {
          const branch = piece(arm, taper, color, 0, h * 0.44, 0.027, h * 0.36)
          branch.rotation.z = sign * 0.46
          piece(arm, orb, colors[1], -sign * 0.16 * h, 0.76 * h, 0.038, 0.051)
        }
        piece(arm, orb, colors[1], 0, h, 0.045, 0.057)
      } else if (border === 'ferns') {
        piece(arm, taper, stem, 0, 0, 0.014, h)
        for (let k = 1; k < 5; k++)
          for (const s of [-1, 1]) {
            const w = (0.185 - 0.025 * k) * h
            piece(arm, orb, color, s * w * 0.7, (0.17 * k + 0.25) * h, w, 0.025, 0.052).rotation.z = s * 0.57
          }
      } else if (j === 0) {
        piece(arm, taper, stem, 0, 0, 0.021, h)
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3
          const petal = piece(arm, orb, color, 0.108 * Math.cos(a), h, 0.109, 0.048, 0.067)
          petal.position.z = 0.108 * Math.sin(a)
          petal.rotation.y = -a
        }
        piece(arm, orb, colors[1], 0, h + 0.036, 0.069, 0.06)
      } else piece(arm, orb, stem, 0, h * 0.28, 0.059, h * 0.35, 0.138)
    }
  }
}
