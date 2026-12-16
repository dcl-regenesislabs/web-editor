import { expect, it } from 'vitest'
import { frameChanges } from './frame-changes'

it('separates a changing subject from the player and ignores slight color noise', () => {
  const before = new Uint8ClampedArray(240 * 144 * 4)
  const after = before.map(() => 6)
  expect(frameChanges(before, after)).toEqual([0, 0, 0])
  for (let y = 0; y < 144; y++) {
    const i = y * 240 * 4
    after.fill(255, i + 160 * 4, i + 200 * 4)
  }
  expect(frameChanges(before, after)).toEqual([0, 0, 50])
})
