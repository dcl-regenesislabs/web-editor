import { TERRAIN_THEME_NAMES } from '../three/terrain-themes'

// not a prefab group name: data.json groups are words a creator wrote
export const TERRAIN_GROUP = '\u0000terrain'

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

/** Whether a search shows the Terrain group: no search, or the start of a word a creator looking for ground types. */
export function terrainMatches(filter: string): boolean {
  const f = filter.trim().toLowerCase()
  return f === '' || (f.length >= 2 && WORDS.some((word) => word.startsWith(f)))
}

/** Whether the Terrain group shows its themes: it is open and the search, if any, still finds it. */
export function terrainOpen(openName: string | undefined, filter: string): boolean {
  return openName === TERRAIN_GROUP && terrainMatches(filter)
}
