import * as T from 'three'
import type { basics } from './craft'
import { point, shell, type Section } from './craft-surfaces'
import { bounded, type Point3 } from './model-geometry'

type Paint = T.Material | T.ColorRepresentation

export function figure({ group, mesh, oval }: ReturnType<typeof basics>) {
  function segment(parent: T.Object3D, material: Paint, start: Point3, end: Point3, radius: number, tip = radius * 0.7, fullness = 1) {
    const origin = point(start)
    const axis = point(end).sub(origin)
    const length = bounded(axis.length(), 'segment length', 1e-5, 1000)
    bounded(radius, 'radius', 1e-5, 1000)
    bounded(tip, 'tip', 1e-5, 1000)
    bounded(fullness, 'fullness', 0.7, 1.5)
    const a = Math.min(radius, length * 0.3)
    const b = Math.min(tip, length * 0.3)
    const profile: Section[] = [
      [0, -0.82 * a, 0, radius * 0.18],
      [0, -0.52 * a, 0, radius * 0.72],
      [0, 0, 0, radius * 0.96, radius],
      [0, length * 0.28, radius * 0.08, radius * fullness, radius * 1.12 * fullness],
      [0, length * 0.56, radius * 0.04, (radius + tip) * 0.5, (radius + tip) * 0.54],
      [0, length * 0.83, 0, tip * 0.92, tip * 0.88],
      [0, length, 0, tip, tip * 0.94],
      [0, length + 0.55 * b, 0, tip * 0.71],
      [0, length + 0.78 * b, 0, tip * 0.15]
    ]
    const part = mesh(parent, material, shell(profile, 14, 2), start)
    part.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), axis.normalize())
    return part
  }

  function hand(parent: T.Object3D, material: Paint, wrist: Point3, side: number, length = 0.18, curl = 0.2) {
    if (side !== -1 && side !== 1) throw Error('Thumb side must be -1 or 1')
    bounded(length, 'hand length', 0.001, 100)
    bounded(curl, 'curl', 0, 1)
    const palm = group(parent, wrist)
    palm.scale.setScalar(length)
    oval(palm, material, [0, -0.26, 0], [0.246, 0.318, 0.119])
    const fingers = [0.47, 0.525, 0.495, 0.385]
    fingers.forEach((reach, i) => {
      const x = side * (1.5 - i) * 0.107
      const bend = 0.06 + curl * (2.95 + i * 0.16)
      const sections: Section[] = []
      for (let j = 0; j <= 6; j++) {
        const f = j / 6
        const r = j === 6 ? 0.026 : 0.059 - f * 0.013
        sections.push([x * (1 + f * (1 - curl) * 0.34), -0.47 - reach * Math.sin(f * bend) / bend,
          -0.03 - reach * (1 - Math.cos(f * bend)) / bend, r, r])
      }
      mesh(palm, material, shell(sections, 8, 1))
    })
    mesh(palm, material, shell([
      [side * 0.11, -0.16, -0.03, 0.104],
      [side * 0.23, -0.28, -0.09, 0.086],
      [side * (0.31 - curl * 0.13), -0.41, -0.155 - curl * 0.084, 0.068],
      [side * (0.34 - curl * 0.27), -0.54, -0.195 - curl * 0.1, 0.038]
    ], 9, 2))
    return palm
  }

  return { segment, hand }
}
