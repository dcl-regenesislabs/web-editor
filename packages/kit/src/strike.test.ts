import { expect, it } from 'vitest'
import { createStrike } from '../runtime-modules/pure/strike'

const position = { x: 0, y: 0, z: 0 }
const pose = { position, rotation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 } }
const reach = { seconds: .4, start: .1, radius: .07, points: [[0, 1, 0], [0, 1, 1], [0, 1, 0]] }

it('sweeps an out-and-back across dropped frames in the player’s moving, rotated frame', () => {
  const strike = createStrike(reach)
  for (const hz of [5, 15, 60, 120]) {
    const hits: number[] = []
    const at = (t: number) => ({ ...pose, position: { ...position, z: t * 8 } })
    const rival = (t: number, y = 1) => ({ x: .8, y, z: t * 8 })
    strike.begin(pose)
    for (let i = 1; i <= .4 * hz; i++) {
      const a = (i - 1) / hz, b = i / hz
      const f = strike.advance(1 / hz, at(b))
      const hit = f.hit(1, rival(a), rival(b), .13)
      if (hit) {
        expect(hit.point.x).toBeCloseTo(.67)
        expect(hit.point.z).toBeCloseTo(hit.time * 8)
        hits.push(hit.time)
      }
      expect(f.hit(2, rival(a, 1.21), rival(b, 1.21), .13)).toBeUndefined()
      expect(f.animation.playbackTime).toBeCloseTo(b)
      expect(f.done).toBe(i === .4 * hz)
    }
    expect(hits).toHaveLength(1)
    expect(hits[0]).toBeCloseTo(.12)
  }
})

it('catches a ball crossing a stationary hand and clears the contact on interruption', () => {
  const strike = createStrike({ ...reach, points: [[0, 1, 0], [0, 1, 0]] })
  const left = { x: -1, y: 1, z: 0 }, right = { ...left, x: 1 }
  for (let i = 0; i < 2; i++) {
    strike.begin(pose)
    expect(strike.advance(.1, pose).hit('ball', left, right, .1)).toBeUndefined()
    const f = strike.advance(1 / 30, pose)
    expect(f.hit('ball', left, right, .1)?.point.x).toBeCloseTo(-.07)
    expect(f.hit('ball', right, left, .1)).toBeUndefined()
    strike.reset()
  }
})
