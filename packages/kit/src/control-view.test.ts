import { expect, it } from 'vitest'
import { controlView } from '../runtime-modules/pure/controlView'
import { makeControl, type Control } from '../runtime-modules/pure/stroke'
import { rotateVec, type Vec3 } from '../runtime-modules/pure/worldTransform'

const feet = { x: 32, y: 7, z: 12 }
const wheel = { axis: [0, 0, 1], pivot: [0, 1.28, .4], range: [-40, 40],
  grips: [-1, 1].map(side => ({ at: [side * .265, 1.28, .4], axis: [0, 1, 0], back: [side, 0, 0] })) }
const targets = [-14, 0, 14].map(x => ({ x: feet.x + x, y: 1, z: feet.z + 24 }))

function clearance(a: Vec3, b: Vec3, point: Vec3) {
  const distances = []
  for (let i = 0; i <= 120; i++) {
    const t = i / 120
    distances.push(Math.hypot(a.x + (b.x - a.x) * t - point.x, a.y + (b.y - a.y) * t - point.y, a.z + (b.z - a.z) * t - point.z))
  }
  return Math.min(...distances)
}

function check(def: Control, aspect: number) {
  const obstruction = { center: { x: 32, y: 8.35, z: 14 }, radius: .51 }
  const options = { aspect, insets: { top: .08, bottom: .1 }, obstacles: [obstruction] }
  const view = controlView(def, feet, 0, targets, options)
  const { rotation: q, position: eye } = view
  const tan = Math.tan(view.fov * Math.PI / 360)
  const visible = (p: Vec3) => {
    const v = rotateVec({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z })
    expect(v.z).toBeGreaterThan(.2)
    expect(Math.abs(v.x / (v.z * tan * aspect))).toBeLessThan(1)
    const screenY = .5 - v.y / (2 * v.z * tan)
    expect(screenY).toBeGreaterThan(options.insets.top)
    expect(screenY).toBeLessThan(1 - options.insets.bottom)
  }
  for (const p of targets) {
    visible(p)
    expect(clearance(eye, p, obstruction.center)).toBeGreaterThan(obstruction.radius)
  }
  const control = makeControl(def)
  for (let i = 0; i <= 40; i++) {
    const frame = control.at(def.range[0] + (def.range[1] - def.range[0]) * i / 40)
    visible({ x: feet.x + frame.feet.x, y: feet.y + 1.93, z: feet.z + frame.feet.z })
    for (const side of [-1, 1])
      visible({ x: feet.x + frame.feet.x + side * .23, y: feet.y + 1.15, z: feet.z + frame.feet.z - .19 })
    for (const grip of def.grips) {
      const [x, y, z] = frame.point(grip.at)
      const hand = { x: feet.x + x, y: feet.y + y, z: feet.z + z }
      visible(hand)
      const head = { x: feet.x + frame.feet.x, y: feet.y + 1.66, z: feet.z + frame.feet.z + .08 }
      expect(clearance(eye, hand, head)).toBeGreaterThan(.245)
    }
  }
  return view
}

it('clears the head and instrument through reversals while keeping the distant field in view', () => {
  const hand = { x: 31.735, y: 8.28, z: 12.4 }
  expect(clearance({ x: 32.9, y: 9.55, z: 11.58 }, hand, { x: 32, y: 8.66, z: 12.08 })).toBeLessThan(.245)
  for (const aspect of [16 / 9, 1600 / 720, 4 / 3]) check(wheel, aspect)
})

it('keeps a wide sliding grip framed as the player steps', () => {
  check({ axis: [1, 0, 0], range: [-1.2, 1.2], travel: .85,
    grips: [{ at: [.22, 1.18, .42], axis: [0, 1, 0], back: [1, 0, 0] }] }, 16 / 9)
})

it('keeps a low handle visible past the torso for either hand', () => {
  for (const side of [-1, 1]) {
    const x = .22 * side
    const grip = { at: [x, 1.18, .45], axis: [0, 1, 0], back: [side, 0, 0] }
    const rail = { axis: [1, 0, 0], range: [-.84, .84], travel: .86, grips: [grip] }
    const field = [-1, 1].flatMap(dx => [0, 4].map(z => ({ x: feet.x + x + dx, y: feet.y + 1, z: feet.z + z })))
    const eye = controlView(rail, feet, 0, field).position
    const control = makeControl(rail)
    for (const value of [0, ...rail.range]) {
      const frame = control.at(value)
      const [dx, y, z] = frame.point(grip.at)
      const hand = { x: feet.x + dx, y: feet.y + y, z: feet.z + z }
      const chest = { ...feet, x: feet.x + frame.feet.x, y: feet.y + 1.32 }
      expect(clearance(eye, hand, chest)).toBeGreaterThan(.245)
    }
  }
})

it('moves the camera when scenery intersects its sight line', () => {
  const first = controlView(wheel, feet, 0, targets).position
  const point = targets[1]
  const center = { x: (first.x + point.x) / 2, y: (first.y + point.y) / 2, z: (first.z + point.z) / 2 }
  const moved = controlView(wheel, feet, 0, targets, { obstacles: [{ center, radius: .5 }] })
  expect(clearance(moved.position, point, center)).toBeGreaterThan(.5)
})

it('falls back for an unmeasured canvas and rejects invalid world points or HUD bounds', () => {
  expect(controlView(wheel, feet, 0, targets, { aspect: 0 })).toEqual(controlView(wheel, feet, 0, targets))
  expect(() => controlView(wheel, feet, 0, [{ ...feet, x: NaN }])).toThrow('finite')
  expect(() => controlView(wheel, feet, 0, targets, { insets: { left: .5 } })).toThrow('center')
})

it('turns the view with the station and stays stable when targets reorder', () => {
  const straight = controlView(wheel, feet, 0, targets)
  const rotated = targets.map(p => ({ x: feet.x + p.z - feet.z, y: p.y, z: feet.z - p.x + feet.x }))
  const lateral = controlView(wheel, feet, 90, rotated.reverse())
  expect(lateral.position.x - feet.x).toBeCloseTo(straight.position.z - feet.z)
  expect(lateral.position.z - feet.z).toBeCloseTo(feet.x - straight.position.x)
  expect(lateral.fov).toBeCloseTo(straight.fov)
})
