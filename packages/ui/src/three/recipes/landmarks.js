import * as T from 'three'
import { tau, polar } from './draw.js'

export function supplies(d, plan) {
  const { root, drum, wood, dark, gold, ring, box, group, rod, glow, oval, painted, wire } = d
  for (const [x, z, v] of [
    [-0.9, 0.19, 1],
    [0.05, 0.08, 0.89],
    [-0.41, 1.06, 1.18]
  ]) {
    const barrel = group(root, [x, 0, z])
    barrel.scale.setScalar(v)
    drum(barrel, wood, 0, 0.39, 0.57, 0.462, 14)
    drum(barrel, wood, 0.57, 0.462, 0.57, 0.39, 14)
    for (const y of [0.08, 0.29, 0.83, 1.055]) ring(barrel, dark, [0, y, 0], 0.405 + 0.045 * Math.sin(y * 2.85), 0.04)
    drum(barrel, gold, 1.14, 0.392, 0.024, 0.392, 14)
    ring(barrel, wood, [0, 1.17, 0], 0.375, 0.032)
  }
  const crate = group(root, [1.15, 0.56, 0.24], [0, -0.4, 0])
  box(crate, wood, [0, 0, 0], [1.1, 1.11, 1.1], 0.025)
  for (const i of [-1, 1]) {
    box(crate, gold, [i * 0.485, 0, 0], [0.1, 1.16, 1.143], 0)
    box(crate, wood, [0, 0, 0.572 * i], [1.38, 0.121, 0.068], 0, [0, 0, i * 0.806])
    box(crate, wood, [0, i * 0.485, 0], [1.12, 0.11, 1.158], 0)
  }
  drum(crate, glow, 0.61, 0.173, 0.285)
  drum(crate, painted, 0.91, 0.224, 0.188, 0.04)
  for (let j = 0; j < 5; j++) ring(root, wood, [0.34, 0.043 + j * 0.066, -0.69], 0.447 - j * 0.021, 0.045)
}
export function awning(d) {
  const { root, wood, rod, box, painted, gold, wire, mat, glow, oval, group } = d
  const canvas = mat('#fff2c9', 'silk')
  for (const x of [-2.2, 2.2]) {
    rod(root, wood, [x, 0, 0.92], [x, 4, 0.92], 0.085)
    rod(root, wood, [x, 0, -1.3], [x, 2.83, -1.3], 0.083)
    for (let i = 0; i < 4; i++) d.ring(root, gold, [x, 2.3 + i * 0.08, -1.3], 0.099, 0.031)
    wire(
      root,
      wood,
      [
        [x, 3.45, 1],
        [x * 1.21, 2, 1.29],
        [x * 1.4, 0, 1.6]
      ],
      0.034
    )
  }
  for (let j = 0; j < 10; j++) {
    const x = (j - 4.5) * 0.5,
      m = j % 2 ? painted : canvas
    const geo = new T.PlaneGeometry(0.51, 2.98, 2, 12)
    const pos = geo.getAttribute('position')
    for (let i = 0; i < pos.count; i++) pos.setZ(i, -0.235 * Math.cos((pos.getY(i) / 2.98) * Math.PI))
    geo.computeVertexNormals()
    m.side = T.DoubleSide
    d.mesh(root, m, geo, [x, 3.06, -0.12], [1.13, 0, 0])
    oval(root, m, [x, 2.42, -1.47], [0.25, 0.32, 0.041])
  }
  box(root, wood, [0, 0.55, 0.195], [4, 1.1, 0.97], 0.034)
  box(root, gold, [0, 1.12, 0.195], [4.3, 0.079, 1.02], 0.012)
  for (let i = 0; i < 9; i++) oval(root, i % 3 ? painted : glow, [(i - 4) * 0.44, 1.3, 0.06], [0.172, 0.205, 0.18])
  const sign = group(root, [0, 2.41, 0.82], [Math.PI / 2, 0, 0])
  d.gear(sign, 0.88, 14)
}
export function bank(d, plan) {
  const { root, random, mat, rock, mesh, leaf, glow, oval } = d
  const sea = plan.biome === 'harbor'
  const flowers = sea ? ['#fa6c44', '#ffe758', '#d13f66'] : ['#c998df', '#8772c7', '#507db3']
  const shades = (sea ? ['#12614e', '#2b9555', '#649a45'] : ['#234a49', '#26585d', '#5f7d6e']).map((v) =>
    mat(v, 'matte')
  )
  const stones = [mat(sea ? '#967668' : '#485276', 'matte'), rock, mat(sea ? '#b3967d' : '#2e3856', 'matte')]
  for (let i = 0; i < 8; i++) {
    const r = 0.32 + random() * 0.82
    const g = mesh(
      root,
      stones[i % 3],
      new T.DodecahedronGeometry(1, 0),
      [(i - 3.5) * 0.62, 0.175, random() * 0.94],
      [random(), random(), random()]
    )
    g.scale.set(r, r * (0.42 + random()), r * 0.84)
  }
  for (let i = 0; i < 9; i++) {
    const x = random() * 5 - 2.5,
      z = -0.4 - random() * 0.68,
      h = random() * 0.82 + 0.46
    for (let j = 0; j < 7; j++) {
      const a = (j * tau) / 7
      leaf(
        root,
        shades[(i + j) % 3],
        [x, 0, z],
        [x + 0.57 * Math.cos(a), h * (0.36 + random() * 0.7), z + 0.57 * Math.sin(a)],
        0.135,
        0.18
      )
    }
    if (i % 2 === 0) {
      const m = mat(flowers[i % 3], 'matte')
      for (let j = 0; j < 5; j++) {
        const a = (j * tau) / 5
        oval(root, m, [x + 0.116 * Math.sin(a), h + 0.09, z + 0.116 * Math.cos(a)], [0.114, 0.059, 0.105])
      }
      oval(root, glow, [x, h + 0.13, z], 0.072)
    }
  }
}
export function spire(d, plan) {
  const { root, rock, painted, gold, dark, box, rod, drum, glow, group, mesh, wire, ring, oval, mat } = d
  const granite = mat('#393553', 'matte')
  for (let k = 0; k < 4; k++)
    box(root, k % 2 ? rock : granite, [0, 0.19 + k * 0.29, 0], [2.46 - k * 0.28, 0.34, 2.46 - k * 0.28], 0.04)
  for (const i of [-1, 1]) {
    box(root, granite, [i * 0.59, 2.6, 0], [0.39, 3.38, 0.64])
    rod(root, granite, [i * 0.59, 4, 0], [i * 0.59, 5.7, 0], 0.37, 0.046, 5)
    wire(
      root,
      gold,
      [
        [i * 0.6, 3.43, -0.32],
        [i * 0.45, 4.05, -0.32],
        [0, 4.67, -0.32]
      ],
      0.05
    )
  }
  const crystal = group(root, [0, 2.67, 0])
  mesh(crystal, glow, new T.OctahedronGeometry(0.41)).scale.y = 2.13
  d.spin(crystal, 'y', 2)
  for (let i = 0; i < 6; i++) {
    const g = group(root, polar((i * tau) / 6, 1.12, 0))
    drum(g, gold, 0, 0.082, 0.435)
    oval(g, glow, [0, 0.53, 0], [0.061, 0.146, 0.061])
  }
}
