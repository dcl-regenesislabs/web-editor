import { expect, it } from 'vitest'
import { holdFrameOffsets } from './hold-frames'

it('samples separate phases of short work loops before the key is released', () => {
  expect(holdFrameOffsets(300)).toEqual([])
  for (const duration of [500, 1000, 3000]) {
    const [first, next] = holdFrameOffsets(duration)
    expect(next).toBeLessThan(duration)
    for (const period of [600, 1000]) {
      const phase = (next - first) / period
      expect(phase).toBeGreaterThan(0.15)
      expect(phase).toBeLessThan(0.8)
    }
  }
})
