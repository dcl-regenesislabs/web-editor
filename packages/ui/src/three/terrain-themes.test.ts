import { expect, it } from 'vitest'
import { terrainTheme } from './terrain-themes'

it('knows its themes by name and refuses every other word, object properties included', () => {
  expect(terrainTheme('snow')?.tree).toBe('conifer')
  expect(terrainTheme(undefined)).toBeNull()
  for (const name of ['jungle', 'constructor', 'toString']) expect(() => terrainTheme(name)).toThrow(/theme is one of meadow/)
})
