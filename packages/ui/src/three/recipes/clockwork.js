import * as T from 'three'
import { tau, polar } from './draw.js'

export function gallery(d) {
  const { root, rock, painted, gold, glow, dark, drum, rod, ring, around, group, box, gear, spin, wire, mesh, oval } = d
  for (const [r, y, t] of [
    [8, 0, 0.085],
    [7.5, 0.085, 0.085],
    [7, 0.17, 0.085]
  ])
    drum(root, rock, y, r, t, r, 64)
  for (const r of [7.8, 7.35, 6.8, 5.9, 3.9]) ring(root, gold, [0, r > 7.5 ? 0.085 : r > 7 ? 0.17 : 0.255, 0], r, 0.046)
  around(root, 16, 6.4, 0.25, (g, i) => {
    if (i > 6 && i < 10) return
    for (const [y, h, r, m] of [
      [0, 0.25, 0.61, rock],
      [0.25, 0.55, 0.45, painted],
      [0.8, 0.16, 0.48, gold],
      [0.96, 4, 0.235, rock],
      [4.96, 0.18, 0.39, gold],
      [5.14, 0.39, 0.5, painted]
    ])
      drum(g, m, y, r, h)
    for (const s of [-1, 1]) {
      rod(g, gold, [s * 0.24, 1, 0], [s * 0.24, 4.97, 0], 0.046)
      wire(
        g,
        gold,
        [
          [s * 0.19, 4.21, 0],
          [s * 0.54, 4.9, 0],
          [s * 1.26, 5.24, -0.12]
        ],
        0.076
      )
    }
    drum(g, glow, 1.23, 0.25, 0.6)
    oval(g, glow, [0, 4.96, -0.47], 0.149)
    if (i % 2 === 0) {
      const dial = group(g, [0, 5.84, -0.21], [Math.PI / 2, 0, 0])
      gear(dial, 0.46, 14)
    }
  })
  for (const [r, y, m, t] of [
    [6.44, 5.7, gold, 0.23],
    [6.44, 6, painted, 0.24],
    [6.44, 6.26, gold, 0.097],
    [6.44, 6.44, glow, 0.04],
    [1.1, 11.95, gold, 0.17]
  ])
    ring(root, m, [0, y, 0], r, t)
  around(root, 16, 0, 6, (g, i) => {
    const pts = []
    for (let k = 0; k <= 9; k++) pts.push([0, 5.98 * Math.sin(k * 0.155), 6.46 * Math.cos(k * 0.155)])
    wire(g, i % 2 ? gold : painted, pts, 0.115)
    if (i % 2 === 0)
      wire(
        g,
        glow,
        pts.map(([x, y, z]) => [x, y - 0.115, z]),
        0.024
      )
  })
  around(root, 80, 6.53, 6, (g, i) => box(g, i % 4 ? gold : glow, [0, 0, 0], [0.096, i % 4 ? 0.3 : 0.66, 0.38], 0))
  drum(root, gold, 12, 0.9, 1, 0.13)
  drum(root, glow, 13, 0.13, 1.6, 0.03)
  const orbit = group(root, [0, 8, 0], [0.18, 0, 0.16])
  for (const [r, i] of [
    [2, 1],
    [3, 2],
    [4.35, 3]
  ]) {
    const p = group(orbit, [0, 0, 0], [i * 0.26, 0, i * 0.14])
    ring(p, gold, [0, 0, 0], r, 0.035)
    const moon = group(p)
    oval(moon, i === 1 ? painted : i === 2 ? glow : gold, [r, 0, 0], 0.17 + 0.09 * i)
    if (i === 3) ring(moon, gold, [r, 0, 0], 0.68, 0.064)
    spin(moon, 'y', 4 - i)
  }
  oval(orbit, glow, [0, 0, 0], 0.7)
  const canopy = mesh(root, painted, new T.SphereGeometry(6.39, 48, 16, -1.55, 3.1, 0.17, 1.34), [0, 6, 0])
  canopy.material.side = T.DoubleSide
}
export function telescope(d) {
  const { root, rock, painted, gold, glow, dark, drum, rod, ring, around, group, box, gear, spin, animate, oval } = d
  for (const [y, h, r, m, t] of [
    [0, 0.13, 1.43, rock],
    [0.13, 0.18, 1.22, gold],
    [0.31, 0.69, 1.02, painted, 0.66],
    [1, 0.12, 0.76, gold],
    [1.12, 0.32, 0.64, dark]
  ])
    drum(root, m, y, r, h, t)
  around(root, 12, 0.83, 0.63, (g) => box(g, gold, [0, 0, 0], [0.078, 0.72, 0.096], 0.01, [-0.47, 0, 0]))
  const mount = group(root, [0, 1.45, 0])
  animate(mount, 'y', [-0.56, 0.22, 0.36, -0.56])
  for (const s of [-1, 1]) {
    box(mount, painted, [0.86 * s, 0.62, 0], [0.26, 1.67, 0.44], 0.09)
    const cog = group(mount, [1.03 * s, 1.26, 0], [0, 0, Math.PI / 2])
    gear(cog, 0.69)
    spin(cog, 'y', s)
    oval(mount, glow, [1.115 * s, 1.26, 0], 0.16)
  }
  const tube = group(mount, [0, 1.26, 0], [1.01, 0, 0])
  animate(tube, 'x', [0, 0.17, 0, -0.11, 0], 2)
  for (const [y, h, r, m] of [
    [-2.42, 0.4, 0.18, gold],
    [-2.02, 0.75, 0.3, dark],
    [-1.27, 1.1, 0.46, gold],
    [-0.17, 2.65, 0.62, painted],
    [2.48, 0.92, 0.77, gold],
    [3.4, 0.24, 0.86, dark],
    [3.64, 0.05, 0.76, glow]
  ]) {
    drum(tube, m, y, r, h)
    for (const v of [y + 0.022, y + h - 0.022]) ring(tube, gold, [0, v, 0], r + 0.01, 0.048)
  }
  around(tube, 12, 0.627, 1.14, (g) => {
    box(g, gold, [0, 0, 0], [0.03, 2.4, 0.026], 0)
    for (const y of [-1, 1]) oval(g, glow, [0, y, 0], 0.045)
  })
  for (const y of [0.18, 1.86]) rod(tube, gold, [0, y, 0.52], [0, y, 0.93], 0.058)
  rod(tube, dark, [0, -0.38, 0.93], [0, 2.07, 0.93], 0.11, 0.165)
}
export function owl(d) {
  const { root, painted, gold, glow, dark, wood, group, oval, ring, rod, drum, gear, spin, animate, leaf, mat } = d
  const ivory = mat('#fff2ce', 'pearl')
  drum(root, dark, 0, 0.61, 0.18)
  drum(root, gold, 0.18, 0.47, 0.15)
  drum(root, painted, 0.33, 0.36, 0.93, 0.22)
  drum(root, gold, 1.26, 0.55, 0.12)
  const body = group(root, [0, 2, 0])
  oval(body, painted, [0, 0, 0], [0.52, 0.69, 0.44])
  const breast = group(body, [0, -0.09, -0.407], [Math.PI / 2, 0, 0])
  gear(breast, 0.244, 14)
  spin(breast, 'y', 2)
  const head = group(body, [0, 0.56, -0.035])
  animate(head, 'y', [0, 0.85, 0.85, -0.65, -0.65, 0])
  oval(head, painted, [0, 0, 0], [0.706, 0.498, 0.545])
  for (const s of [-1, 1]) {
    rod(head, gold, [0.436 * s, 0.23, 0.04], [0.74 * s, 0.77, 0.135], 0.206, 0.012)
    oval(head, ivory, [0.28 * s, 0, -0.318], [0.388, 0.395, 0.226])
    ring(head, gold, [0.3 * s, 0.036, -0.538], 0.256, 0.047, 'z')
    oval(head, dark, [0.3 * s, 0.036, -0.548], [0.23, 0.23, 0.087])
    oval(head, glow, [0.3 * s, 0.036, -0.62], [0.15, 0.15, 0.047])
    oval(head, dark, [0.3 * s, 0.036, -0.653], [0.074, 0.091, 0.031])
    oval(head, ivory, [0.3 * s - 0.045, 0.09, -0.69], 0.029)
    const wing = group(body, [s * 0.44, 0.33, 0.017], [0, 0, s * 0.25])
    animate(wing, 'z', [0, 0, 0, s * 1.37, s * 1.12, s * 1.42, 0, 0], 2)
    for (let i = 0; i < 7; i++)
      leaf(
        wing,
        i % 2 ? painted : gold,
        [0, 0, 0],
        [s * (0.21 + 0.068 * i), -0.84 - 0.038 * i, -0.28 + 0.106 * i],
        0.15,
        0.012
      )
    for (let j = -1; j <= 1; j++)
      rod(body, gold, [s * 0.2 + j * 0.078, -0.53, -0.02], [s * 0.2 + j * 0.078, -0.62, -0.28], 0.039, 0.01)
  }
  rod(head, gold, [0, -0.067, -0.52], [0, -0.326, -0.669], 0.124, 0.009)
}
