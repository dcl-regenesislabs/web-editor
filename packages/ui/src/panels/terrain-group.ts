import { TERRAIN_THEME_NAMES } from '../actions/terrain-ground'

// Ground comes from the Terrain card now. These stay in the kit so scenes that placed them keep working
// and can update them; the Prefabs tab just stops offering them for new ground.
export const RETIRED_BUILTINS = new Set([
  'landscape-alien', 'landscape-autumn', 'landscape-beach', 'landscape-canyon', 'landscape-city', 'landscape-desert',
  'landscape-meadow', 'landscape-snow', 'landscape-spooky', 'landscape-volcano', 'landscape-ocean', 'island'
])

export function retiredBuiltin(ref: string): boolean {
  return ref.startsWith('builtin:') && RETIRED_BUILTINS.has(ref.slice('builtin:'.length))
}

const WORDS = ['terrain', 'ground', 'landscape', 'island', 'ocean', 'sea', 'hills', ...TERRAIN_THEME_NAMES]

/** Whether a search shows the Terrain group: empty, or a word a creator looking for ground types. */
export function terrainMatches(filter: string): boolean {
  const f = filter.trim().toLowerCase()
  return f === '' || WORDS.some((word) => word.includes(f) || f.includes(word))
}
