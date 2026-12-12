import { describe, expect, it } from 'vitest'
import { prefabFolders } from '../prefabs/builtin-fixtures'
import { RETIRED_BUILTINS, TERRAIN_GROUP, retiredBuiltin, terrainMatches, terrainOpen } from './terrain-group'

describe('the landscapes the Prefabs tab no longer offers', () => {
  // a renamed folder would quietly come back to the tab
  it('name built-in prefabs that exist', () => {
    const folders = prefabFolders()
    for (const slug of RETIRED_BUILTINS) expect(folders, slug).toContain(slug)
  })

  it('hide only the built-in, never a creator library copy of the same name', () => {
    expect(retiredBuiltin('builtin:landscape-meadow')).toBe(true)
    expect(retiredBuiltin('user:landscape-meadow')).toBe(false)
    expect(retiredBuiltin('builtin:sea')).toBe(false)
  })
})

describe('the Terrain group in a search', () => {
  it('shows for the start of a ground word, not for words that merely contain one', () => {
    expect(terrainMatches('')).toBe(true)
    expect(terrainMatches('sno')).toBe(true)
    expect(terrainMatches('landscape')).toBe(true)
    expect(terrainMatches('seat')).toBe(false)
    expect(terrainMatches('underground')).toBe(false)
    expect(terrainMatches('s')).toBe(false)
  })
})

describe('the open Terrain group', () => {
  // like any group, it gives way to a search it does not match, so the search still shows its prefabs
  it('stays open for a ground search and closes for any other', () => {
    expect(terrainOpen(TERRAIN_GROUP, '')).toBe(true)
    expect(terrainOpen(TERRAIN_GROUP, 'snow')).toBe(true)
    expect(terrainOpen(TERRAIN_GROUP, 'chair')).toBe(false)
    expect(terrainOpen('Doors', '')).toBe(false)
  })
})
