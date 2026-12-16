import * as T from 'three'
import { polar, tau } from './draw.js'

export function chest(d) {
  const { root, box, rod, gold, dark, wood, group, oval, ring, glow, mesh, mat } = d
  for (let i = 0; i < 4; i++) box(root, wood, [0, 0.19 + i * 0.25, 0], [2, 0.235, 1.25], 0.025)
  for (const x of [-0.84, 0, 0.84]) {
    box(root, gold, [x, 0.58, 0], [0.136, 1.075, 1.32], 0.015)
    for (const y of [0.18, 0.59, 0.97]) oval(root, dark, [x, y, -0.678], 0.033)
  }
  for (const y of [0.08, 1.08]) box(root, gold, [0, y, 0], [2.11, 0.09, 1.337])
  box(root, dark, [0, 0.854, -0.73], [0.42, 0.55, 0.11], 0.066)
  ring(root, gold, [0, 0.89, -0.81], 0.138, 0.028, 'z')
  oval(root, glow, [0, 0.89, -0.81], 0.084)
  for (let i = 0; i < 38; i++) {
    const x = (d.random() - 0.5) * 1.7,
      z = (d.random() - 0.5) * 0.94
    const pile = group(root, [x, 1.14 + 0.18 * d.random(), z], [d.random(), 0, d.random()])
    rod(pile, gold, [0, 0, 0], [0, 0.04, 0], 0.134)
  }
}
export function lid(d) {
  const { root, mesh, wood, rod, gold, box } = d
  const dome = mesh(
    root,
    wood,
    new T.CylinderGeometry(0.66, 0.66, 2.02, 18, 1, false, 0, Math.PI),
    [0, 0, -0.65],
    [0, 0, Math.PI / 2]
  )
  for (const x of [-0.84, 0, 0.84])
    mesh(
      root,
      gold,
      new T.CylinderGeometry(0.688, 0.688, 0.136, 18, 1, false, 0, Math.PI),
      [x, 0, -0.65],
      [0, 0, Math.PI / 2]
    )
  box(root, gold, [0, -0.04, -0.65], [2.07, 0.12, 1.346], 0.026)
}
export function token(d) {
  const { root, glow, painted, wood, gold, rod, ring, box, drum, spin, group, around } = d
  drum(root, wood, 0, 0.19, 1.24, 0.16, 10)
  drum(root, gold, 1.19, 0.38, 0.12)
  const wheel = group(root, [0, 2.02, 0])
  spin(wheel)
  ring(wheel, gold, [0, 0, 0], 0.58, 0.054, 'z')
  around(group(wheel, [0, 0, 0], [Math.PI / 2, 0, 0]), 8, 0.22, 0, (g, i) =>
    rod(g, i % 2 ? glow : painted, [0, 0, -0.22], [0, 0, i % 2 ? 0.3 : 0.16], 0.095, 0.005)
  )
  d.oval(wheel, glow, [0, 0, 0], 0.144)
}
export function lighthouse(d) {
  const { root, rock, painted, gold, dark, glow, drum, around, rod, ring, group, spin, box, mat, oval } = d
  const white = mat('#f5e1bd', 'matte')
  drum(root, rock, 0, 3.45, 0.65, 3.22)
  for (let i = 0; i < 6; i++) {
    const r = 2.84 - 0.19 * i,
      y = i * 1.75 + 0.65
    drum(root, i % 2 ? painted : white, y, r, 1.75, r - 0.19, 36)
    ring(root, gold, [0, y + 0.05, 0], r, 0.063)
    around(root, 6, r - 0.076, y + 0.85, (g) => {
      box(g, dark, [0, 0, 0], [0.58, 0.92, 0.075], 0.03)
      box(g, glow, [0, 0, 0.05], [0.398, 0.78, 0.043], 0)
      box(g, dark, [0, 0, 0.09], [0.47, 0.07, 0.04], 0)
    })
  }
  drum(root, dark, 11.15, 1.78, 0.58, 2.67)
  drum(root, gold, 11.73, 2.67, 0.19)
  drum(root, glow, 12, 1.29, 2.2)
  around(root, 12, 1.39, 13.15, (g) => rod(g, dark, [0, -1.25, 0], [0, 1.22, 0], 0.085))
  around(root, 22, 2.57, 11.86, (g) => rod(g, dark, [0, 0, 0], [0, 0.97, 0], 0.044))
  ring(root, gold, [0, 12.83, 0], 2.57, 0.059)
  drum(root, painted, 14.16, 2.09, 2, 0.1)
  rod(root, gold, [0, 16, 0], [0, 17.5, 0], 0.09, 0.018)
  const watch = group(root, [0, 13.18, 0])
  spin(watch)
  oval(watch, gold, [0, 0, 1.48], [0.81, 0.81, 0.25])
  oval(watch, glow, [0, 0, 1.67], [0.68, 0.68, 0.2])
}
export function ship(d) {
  const { root, rod, wood, dark, around, wire, painted, group, box, mat, gold, oval, mesh, animate } = d
  const sail = mat('#ffe8bc', 'silk')
  sail.side = T.DoubleSide
  const deck = group(root, [0, 0.55, 0])
  animate(deck, 'z', [-0.055, 0.06, -0.055])
  oval(deck, wood, [0, 0.13, 0], [4.95, 0.94, 1.56])
  for (const s of [-1, 1]) {
    wire(
      deck,
      gold,
      [
        [-4.8, 1, 0],
        [-3, 0.8, s * 1.14],
        [0, 0.69, s * 1.59],
        [3, 0.8, s * 1.14],
        [4.8, 1, 0]
      ],
      0.115
    )
    for (let i = -3; i <= 3; i++) oval(deck, dark, [i, 0.23, s * 1.56 * Math.sqrt(1 - (i * i) / 25)], 0.21)
  }
  for (const [x, h] of [
    [-2.35, 5.9],
    [0, 8.3],
    [2.55, 5.48]
  ]) {
    rod(deck, wood, [x, 0, 0], [x, h, 0], 0.17, 0.089)
    wire(
      deck,
      dark,
      [
        [-4.6, 1, 0],
        [x, h, 0],
        [4.6, 1, 0]
      ],
      0.034
    )
    for (let i = 0; i < 2; i++) {
      const y = h * (i ? 0.83 : 0.54),
        w = (x === 0 ? 3.76 : 2.56) * (i ? 0.76 : 1)
      rod(deck, wood, [x - w * 0.5, y, 0], [x + w * 0.5, y, 0], 0.073)
      const geo = new T.PlaneGeometry(w * 0.93, h * 0.245, 12, 10),
        pos = geo.getAttribute('position')
      for (let j = 0; j < pos.count; j++) pos.setZ(j, -0.66 * Math.cos((pos.getY(j) * Math.PI) / (h * 0.245)))
      geo.computeVertexNormals()
      mesh(deck, i && x === 0 ? painted : sail, geo, [x, y - 0.122 * h, 0]).material.side = T.DoubleSide
    }
    box(deck, painted, [x + 0.73, h - 0.23, 0], [1.45, 0.5, 0.054], 0.016)
  }
}
export function crypt(d) {
  const { root, rock, gold, painted, glow, dark, mesh, box, group, rod, around, ring, oval, spin } = d
  box(root, rock, [0, 3.5, 0], [9, 7, 4.2], 0.09)
  for (const x of [-4, -2, 2, 4]) {
    box(root, dark, [x, 3.6, -2.31], [0.72, 7.5, 0.77], 0.03)
    rod(root, painted, [x, 7.3, -2.31], [x, 10.5, -2.31], 0.64, 0.025, 6)
    for (const y of [1, 5.8, 7]) box(root, glow, [x, y, -2.31], [0.84, 0.115, 0.9], 0)
  }
  for (const s of [-1, 1]) box(root, painted, [s * 2.4, 8.06, 0], [5.92, 0.4, 5.2], 0.04, [0, 0, -s * 0.54])
  const door = group(root, [0, 0, -2.22])
  box(door, dark, [0, 1.97, 0], [3.21, 4.03, 0.2])
  oval(door, dark, [0, 4, 0], [1.6, 1.56, 0.115])
  for (const s of [-1, 1]) rod(door, glow, [s * 1.6, 0, -0.18], [s * 1.6, 4, -0.18], 0.084)
  mesh(door, glow, new T.TorusGeometry(1.6, 0.084, 8, 32, Math.PI), [0, 4, -0.18])
  const eye = group(root, [0, 6.87, -2.65])
  spin(eye, 'z')
  ring(eye, gold, [0, 0, 0], 1, 0.073, 'z')
  for (let i = 0; i < 3; i++) box(eye, glow, [0, 0, 0], [1.73, 0.074, 0.088], 0, [0, 0, (i * Math.PI) / 3])
}
export function grave(d) {
  const { root, rock, glow, box, oval, rod, group, painted } = d
  const stone = group(root, [0, 0.14, 0], [0, 0.1, -0.074])
  box(root, rock, [0, 0.14, 0], [1.44, 0.28, 0.81])
  box(stone, rock, [0, 0.67, 0], [1.1, 1.32, 0.46], 0.066)
  oval(stone, rock, [0, 1.24, 0], [0.549, 0.61, 0.244])
  for (const y of [0.54, 0.77, 0.96]) box(stone, painted, [0, y, -0.24], [y * 0.64, 0.063, 0.019], 0)
  d.ring(stone, glow, [0, 1.35, -0.238], 0.185, 0.023, 'z')
}
export function revenant(d, plan, leader = false) {
  const { root, mat, box, rod, group, glow, dark, oval, gold, animate, wire, painted } = d
  const skin = mat(leader ? '#7468b3' : '#68b797', 'matte')
  const coat = mat(leader ? '#8d235f' : '#304461', 'leather')
  const torso = group(root, [0, 1.1, 0], [-0.21, 0, 0.08])
  animate(torso, 'z', [-0.14, 0.13, -0.14])
  box(torso, coat, [0, 0.33, 0], [0.77, 0.91, 0.51], 0.11)
  box(torso, dark, [0, -0.01, 0], [0.73, 0.23, 0.54], 0.046)
  const head = group(torso, [0, 1, -0.087], [0, 0.04, -0.19])
  animate(head, 'y', [0, 0.3, 0, -0.14, 0])
  box(head, skin, [0, 0, 0], [0.78, 0.73, 0.68], 0.15)
  box(head, dark, [0, 0.28, 0.041], [0.78, 0.23, 0.67], 0.071)
  box(head, dark, [0, -0.194, -0.324], [0.376, 0.124, 0.082], 0.019)
  for (const s of [-1, 1]) {
    oval(head, dark, [s * 0.154, 0.022, -0.328], [0.152, 0.166, 0.069])
    oval(head, glow, [s * 0.156, 0.023, -0.382], [0.096, 0.096, 0.04])
    box(head, '#fff2b5', [0.1 * s, -0.173, -0.38], [0.068, 0.082, 0.04], 0.006)
    if (leader)
      wire(
        head,
        gold,
        [
          [s * 0.27, 0.24, 0.044],
          [s * 0.54, 0.4, 0.025],
          [s * 0.49, 0.826, 0.032]
        ],
        [0.16, 0.09, 0.011]
      )
    const arm = group(torso, [s * 0.394, 0.571, 0], [-0.13, 0, 0])
    animate(arm, 'x', [s * 0.24, -s * 0.24, s * 0.24])
    rod(arm, coat, [0, 0, 0], [s * 0.061, -0.21, -0.51], 0.188, 0.145, 9)
    rod(arm, skin, [s * 0.061, -0.21, -0.51], [0, -0.06, -0.89], 0.14, 0.113, 9)
    oval(arm, skin, [0, -0.06, -0.91], [0.164, 0.113, 0.18])
    const leg = group(root, [s * 0.19, 1.1, 0])
    animate(leg, 'x', [s * 0.47, -s * 0.47, s * 0.47])
    box(leg, dark, [0, -0.466, 0], [0.295, 0.877, 0.31], 0.038)
    box(leg, coat, [0, -0.916, -0.066], [0.325, 0.242, 0.48], 0.04)
  }
}
