import { describe, expect, it } from 'vitest'
import { prefabFolders } from '../prefabs/builtin-fixtures'
import { RETIRED_BUILTINS, retiredBuiltin } from './terrain-group'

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
