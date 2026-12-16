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

function frond() {
  const points: number[] = []
  const faces: number[] = []
  for (let i = 0; i < 5; i++) {
    for (const side of [-1, 1]) {
      const a = points.length / 3
      const y = 0.24 + i * 0.14,
        w = side * (0.23 - 0.032 * i)
      points.push(
        0,
        y,
        0,
        w * 0.43,
        y + 0.13,
        0,
        w,
        y + 0.16,
        -0.034,
        w * 0.55,
        y + 0.025,
        -0.018,
        w * 0.47,
        y + 0.08,
        0.035
      )
      for (let j = 0; j < 4; j++) {
        const b = a + j,
          c = a + ((j + 1) % 4)
        faces.push(a + 4, side > 0 ? c : b, side > 0 ? b : c)
      }
    }
  }
  const leaf = new T.BufferGeometry()
  leaf.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  leaf.setIndex(faces)
  leaf.computeVertexNormals()
  return leaf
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
  const flowers = [spec.tile, spec.light, spec.metal].map((pigment, i) =>
    new T.Color(pigment).lerp(new T.Color(['#df4763', '#ffc335', '#fff2ee'][i]), 0.76)
  )
  const colors = [spec.tile, spec.light, spec.metal].map(
    (color, i) =>
      new T.MeshStandardMaterial({
        color: border === 'flowers' ? flowers[i] : border === 'ferns' ? ['#619846', '#98b44d', '#3e7e53'][i] : color,
        side: border === 'ferns' ? T.DoubleSide : T.FrontSide,
        roughness: gem ? 0.2 : 0.71,
        metalness: gem ? 0.27 : 0,
        ...(fan || gem ? { emissive: color, emissiveIntensity: i === 1 ? 0.8 : 0.16 } : {})
      })
  )
  const leaf = frond()
  const orb = new T.IcosahedronGeometry(1)
  const bud = new T.OctahedronGeometry(1)
  const taper = new T.CylinderGeometry(0.45, 1, 1, 5, 1, fan).translate(0, 0.5, 0)
  const tip = new T.ConeGeometry(1, 1, 5).translate(0, 0.5, 0)
  const focal = route[route.length - 1]
  const stop = focal.z
  const rate = fan || gem ? 1.4 : 5.4
  const ring = Math.round(focal.radius * density * rate * 4)
  const count = ring + Math.round((stop - route[0].z + 6) * density * rate)
  for (let i = 0; i < Math.min(count, border === 'ferns' ? 105 : 200); i++) {
    const a = Math.floor(i / 5) * 2.4 + rng() * 0.43
    const d = focal.radius + 0.6 + rng() * 1.9
    const z = i < ring ? stop + Math.cos(a) * d : route[0].z - 2 + (stop - route[0].z + 2) * rng()
    const x =
      i < ring
        ? focal.x + Math.sin(a) * d
        : districtSample(route, z).x + (i % 2 ? 1 : -1) * (plan.pathWidth * 0.5 + 0.5 + 5 * rng() ** 2)
    const size = (0.65 + rng() * 0.8) * (fan || gem ? 1 : 0.69)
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
          piece(arm, bud, colors[1], -sign * 0.16 * h, 0.76 * h, 0.038, 0.051)
        }
        piece(arm, bud, colors[1], 0, h, 0.045, 0.057)
      } else if (border === 'ferns') {
        piece(arm, taper, stem, 0, 0, 0.014, h)
        piece(arm, leaf, color, 0, 0, h, h).rotation.y = rng() * 0.7 - 0.35
      } else if (j < 3) {
        arm.rotation.z = 0.09 + j * 0.22
        piece(arm, taper, stem, 0, 0, 0.021, h)
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI) / 3
          const petal = piece(arm, bud, color, 0.108 * Math.cos(a), h, 0.129, 0.046, 0.085)
          petal.position.z = 0.108 * Math.sin(a)
          petal.rotation.set(0, -a, 0.3, 'YXZ')
        }
        piece(arm, bud, colors[1], 0, h + 0.036, 0.08, 0.068)
      } else piece(arm, orb, stem, 0, h * 0.28, 0.059, h * 0.35, 0.138)
    }
  }
}
