import { expect, it } from 'vitest'
import { makeControl } from '../runtime-modules/pure/stroke'

const grip = { at: [.22, 1.18, .42], axis: [0, 1, 0], back: [1, 0, 0], radius: .026 }
const track = { axis: [2, 0, 0], range: [-1.2, 1.2], travel: .85, grips: [grip] }

it('samples hand, body and equipment from position through stops, reversals and end limits', () => {
  const control = makeControl(track)
  for (const x of [0, .3, .8, .8, -.92, -2, 0, 2, 0]) {
    const f = control.at(x)
    const target = Math.max(-1.2, Math.min(1.2, x))
    expect(f.position.x).toBeCloseTo(target)
    expect(f.feet.x).toBeCloseTo(.85 * target)
    expect(f.feet.x - f.grips.RightGrip.at[0]).toBeCloseTo(target + .22)
    expect(f.playbackTime / control.seconds).toBeCloseTo((target + 1.2) / 2.4)
  }
  expect(() => control.at(NaN)).toThrow(/finite/)
})

it('keeps both hands on the same wheel across the centreline', () => {
  const wheel = makeControl({ axis: [0, 0, 1], pivot: [0, 1.18, .42], range: [-120, 120],
    grips: [grip, { ...grip, at: [-.22, 1.18, .42], back: [-1, 0, 0] }] })
  for (const deg of [120, -120, 0, -90, 90]) {
    const f = wheel.at(deg)
    expect(f.feet.x).toBe(0)
    expect(f.grips.RightGrip.at[0]).toBeCloseTo(-.22 * Math.cos(deg * Math.PI / 180))
    expect(f.grips.LeftGrip.at[1]).toBeCloseTo(1.18 - .22 * Math.sin(deg * Math.PI / 180))
  }
})

it('rejects invalid travel, handles and zero range before a scene runs', () => {
  expect(() => makeControl({ ...track, range: [1, 1] })).toThrow(/range/)
  expect(() => makeControl({ ...track, pivot: [1, 0, 0] })).toThrow(/travel/)
  expect(() => makeControl({ ...track, axis: [0, 1, 0] })).toThrow(/travel/)
  expect(() => makeControl({ ...track, grips: [grip, grip] })).toThrow(/hand/)
  expect(() => makeControl({ ...track, grips: [] })).toThrow(/grip/)
})
