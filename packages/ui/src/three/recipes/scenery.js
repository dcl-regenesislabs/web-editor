import * as T from 'three'
import { tau, polar } from './draw.js'

export function lamps(d, plan) {
  const { root, rod, gold, glow, group, ring, drum, painted, around, wire, wood, box } = d
  const sea = plan.biome === 'harbor'
  drum(root, wood, 0, 0.24, 2.8, 0.085, 10)
  for (const y of [0.12, 0.38, 2.38, 2.7]) drum(root, gold, y, y < 1 ? 0.26 : 0.15, 0.085)
  const lamp = group(root, [0, 2.73, 0])
  drum(lamp, glow, 0, 0.24, 0.58, 0.29, 8)
  around(lamp, 6, 0.268, 0.28, (g) => rod(g, gold, [0, -0.31, 0], [0, 0.31, 0], 0.024))
  drum(lamp, painted, 0.59, 0.43, 0.27, 0.09, 8)
  drum(lamp, gold, 0.85, 0.075, 0.24, 0.01)
  if (sea) {
    box(root, wood, [0, 2.34, 0], [1.58, 0.095, 0.1], 0)
    for (const s of [-1, 1])
      wire(
        root,
        gold,
        [
          [0, 1.53, 0],
          [s * 0.27, 1.9, 0],
          [s * 0.73, 2.33, 0]
        ],
        0.027
      )
  } else ring(lamp, gold, [0, 0.34, 0], 0.6, 0.035, 'z')
}
export function flora(d, plan) {
  const { root, random, leaf, group, rod, mat, circle, oval, glow, wood, wire, mesh } = d
  const sea = plan.biome === 'harbor',
    haunt = plan.biome === 'catacombs'
  const greens = sea
    ? ['#117556', '#30a767', '#88bb40']
    : haunt
      ? ['#642070', '#b83298', '#3d367b']
      : ['#187064', '#389585', '#ad4b4c']
  const colors = greens.map((c) => mat(c, 'matte'))
  if (sea) {
    for (let i = 0; i < 17; i++) {
      const at = (t) => [t * t * 0.004, t * 0.32, Math.sin(t / 6) * 0.5]
      rod(root, wood, at(i), at(i + 1), 0.33 - i * 0.009, 0.29 - i * 0.009, 10)
    }
    const crown = group(root, [1.15, 5.39, 0.16])
    circle(13, (a, i) => {
      const g = group(crown, [0, 0, 0], [0, a, 0])
      const l = 2.3 + random() * 1.2,
        h = (i % 3) - 1.45
      leaf(g, colors[i % 3], [0, 0, 0], [0, h, l], 0.52, 1)
      for (let j = 1; j < 8; j++)
        for (const side of [-1, 1]) {
          const t = j / 9,
            y = t * h + Math.sin(t * Math.PI)
          leaf(
            g,
            colors[(i + (j % 2)) % 3],
            [0, y, t * l],
            [side * Math.sin(t * Math.PI) * 0.84, y - 0.29, t * l + 0.43],
            0.15,
            0.09
          )
        }
    })
    for (const s of [-1, 1]) oval(crown, wood, [0.24 * s, -0.16, 0], [0.24, 0.3, 0.24])
  } else {
    wire(
      root,
      wood,
      [
        [0, 0, 0],
        [0.18, 2, 0],
        [-0.18, 3.7, 0.25],
        [0.27, 5.4, 0.12]
      ],
      [0.62, 0.37, 0.21, 0.046],
      10
    )
    circle(7, (a, i) => {
      const g = group(root, [0, 1.4 + i * 0.36, 0], [0, a, 0])
      wire(
        g,
        wood,
        [
          [0, 0, 0],
          [0, 0.49, 0.8],
          [0, 0.67, 1.35],
          [0.22, 1.65, 1.83]
        ],
        [0.24, 0.18, 0.13, 0.035]
      )
      rod(g, wood, [0, 0.6, 1.18], [-0.5, 1.15, 2.29], 0.105, 0.02)
      if (!haunt) mesh(g, colors[i % 3], new T.IcosahedronGeometry(1.17, 1), [0.25, 1.7, 1.7]).scale.y = 0.65
      rod(g, wood, [0, 0.57, 1.22], [0, 0.02, 1.22], 0.015)
      oval(g, glow, [0, 0, 1.22], [0.09, 0.17, 0.09])
    })
  }
  circle(15, (a, i) =>
    leaf(root, colors[i % 3], polar(a, 0.21), polar(a, 1 + random(), 0.24 + random() * 0.48), 0.16, 0.45)
  )
}

export function pennants(d) {
  const { root, wire, glow, painted, gold, box, group, animate } = d
  const points = []
  for (let i = 0; i <= 16; i++) {
    const x = i * 0.5 - 4,
      y = 2.5 - 0.72 * (1 - (x * x) / 16)
    points.push([x, y, 0])
    if (i % 2 === 1) {
      const g = group(root, [x, y, 0])
      d.mesh(g, i % 4 === 1 ? painted : gold, new T.ConeGeometry(0.24, 0.62, 4), [0, -0.3, 0], [Math.PI, 0.78, 0])
      animate(g, 'x', [0, 0.24, -0.14, 0], 2)
    } else d.oval(root, glow, [x, y, 0], 0.055)
  }
  wire(root, gold, points, 0.016)
}
