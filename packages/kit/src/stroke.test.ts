import { expect, it } from 'vitest'
import { makeStroke } from '../runtime-modules/pure/stroke'

const lever = { axis: [2,0,0], pivot: [.26,1.07,.4], keys: [[0,0],[.3,-30],[.5,-30],[.9,0]], contact: .3 }

it('keeps the handle, its shaft and the moving part on the same hinge', () => {
  const stroke = makeStroke(lever)
  const f = stroke.at(.3)
  const grip = f.grip({ at: [.26,1.27,.4], axis: [0,1,0], back: [1,0,0], radius: .027 }).RightGrip
  expect(grip.at[0]).toBeCloseTo(-.26)
  expect(grip.at[1]).toBeCloseTo(1.07 + .2 * Math.cos(Math.PI / 6), 7)
  expect(grip.at[2]).toBeCloseTo(.3, 7)
  expect(grip.axis[2]).toBeCloseTo(-.5, 7)
  expect(grip.back).toEqual([-1,0,0])
  expect(f.rotation.x).toBeCloseTo(-Math.sin(Math.PI / 12))
  expect(f.position.z + 1.07 * grip.axis[2] + .4 * grip.axis[1]).toBeCloseTo(.4)
  expect(stroke.at(3).value).toBe(0)
})

it('commits once on a skipped frame and lets a cancelled press restart cleanly', () => {
  const press = makeStroke({ axis: [0,-1,0], keys: [[0,0],[.12,.18],[.4,0]], contact: .12 })
  expect(press.at(.06).position.y).toBeCloseTo(-.09)
  expect(press.at(.12).direction([1,0,0])).toEqual([1,0,0])
  expect(press.advance(.5).hit).toBe(false)
  press.start()
  expect(press.advance(.05).hit).toBe(false)
  expect(press.reset().value).toBe(0)
  expect(press.advance(.5).hit).toBe(false)
  for (const dt of [1/30, 1/60, 1/120, .51]) {
    press.start()
    let hits = 0
    for (let t = 0; t < .6; t += dt) if (press.advance(dt).hit) hits++
    expect(hits).toBe(1)
  }
})

it('rejects invalid axes, time keys and unreachable contact times', () => {
  expect(() => makeStroke({ ...lever, axis: [0,0,0] })).toThrow(/axis/)
  expect(() => makeStroke({ ...lever, keys: [[0,0],[0,3]] })).toThrow(/time/)
  expect(() => makeStroke({ ...lever, contact: 1 })).toThrow(/contact/)
})

it('keeps each hand on its side of a turning wheel, even beyond a quarter turn', () => {
  const wheel = makeStroke({ axis:[0,0,1], pivot:[0,1,.5], keys:[[0,0],[1,120]], contact:.5 })
  const f = wheel.at(1)
  for (const side of [-1,1]) {
    const handle = f.grip({ at:[side*.2,1,.5], axis:[0,1,0], back:[side,0,0] })
    const held = handle[side > 0 ? 'RightGrip' : 'LeftGrip']
    expect(held.at[0]).toBeCloseTo(side*.1)
    expect(held.at[1]).toBeCloseTo(1 + side * Math.sqrt(3) / 10)
    expect(held.axis[0]).toBeCloseTo(Math.sqrt(3)/2)
  }
})

it('releases from the tangent of the throwing arc even on a late frame', () => {
  const arm = makeStroke({ axis:[1,0,0], pivot:[.2,1.4,0], keys:[[0,-60],[.4,60]], contact:.2 })
  const ball = [.2,1.9,0]
  const release = arm.at(arm.contact)
  expect(release.point(ball)).toEqual(ball)
  expect(release.velocityAt(ball)[2]).toBeCloseTo(1.25 * Math.PI)
  const local = { x: .2, y: 1.9, z: 0 }
  expect(release.point(local)).toEqual(local)
  expect(release.velocityAt(local).z).toBeCloseTo(1.25 * Math.PI)
  expect(arm.at(0).direction({ x: 0, y: 1, z: 0 }).z).toBeCloseTo(-Math.sin(Math.PI / 3))
  arm.start()
  arm.advance(.18)
  const f = arm.advance(.12)
  expect(f.hit).toBe(true)
  expect(f.afterContact).toBeCloseTo(.1)
  expect(arm.advance(.2).hit).toBe(false)
})
