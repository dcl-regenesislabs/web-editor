import type { LibraryName } from './materials'
import type { TreeKind } from './model-nature'
import type { TerrainEdge, TerrainStyle } from './model-terrain'

export type TerrainColor = 'ground' | 'rock' | 'path' | 'shore' | 'water' | 'lava' | 'horizon'

export interface TerrainTheme {
  ground: LibraryName
  rock: LibraryName
  path: LibraryName
  shore: LibraryName
  colors: Partial<Record<TerrainColor, string>>
  tree: TreeKind
  leaves: string
  bark: string
  style: TerrainStyle
  edge: TerrainEdge
}

// What each place looks like when a model names only its theme; every option the model sets wins over it.
export const TERRAIN_THEMES = {
  meadow: { ground: 'grass', rock: 'mossy-rock', path: 'gravel', shore: 'sand', colors: {}, tree: 'broadleaf', leaves: '#607b38', bark: '#ffffff', style: 'hills', edge: 'rim' },
  tropical: { ground: 'grass', rock: 'rock', path: 'sand', shore: 'sand', colors: { ground: '#b8d070', shore: '#f4e2b8' }, tree: 'palm', leaves: '#5e9a3a', bark: '#c9a77a', style: 'hills', edge: 'sea' },
  autumn: { ground: 'grass', rock: 'rock', path: 'gravel', shore: 'sand', colors: { ground: '#c8a860', horizon: '#e0c9a6' }, tree: 'broadleaf', leaves: '#c8642a', bark: '#ffffff', style: 'hills', edge: 'rim' },
  desert: { ground: 'sand', rock: 'rock', path: 'gravel', shore: 'sand', colors: { ground: '#f0c890', rock: '#d0905a', horizon: '#ecd6b0' }, tree: 'cactus', leaves: '#5c8a3c', bark: '#ffffff', style: 'dunes', edge: 'open' },
  canyon: { ground: 'sand', rock: 'rock', path: 'gravel', shore: 'sand', colors: { ground: '#e0a070', rock: '#c0603a', horizon: '#e8c0a0' }, tree: 'cactus', leaves: '#5c8a3c', bark: '#ffffff', style: 'terraces', edge: 'rim' },
  snow: { ground: 'snow', rock: 'rock', path: 'gravel', shore: 'ice', colors: { rock: '#9aa4b0', horizon: '#e6eef4', water: '#5d8ea6' }, tree: 'conifer', leaves: '#2f5a44', bark: '#ffffff', style: 'ridges', edge: 'rim' },
  volcanic: { ground: 'gravel', rock: 'rock', path: 'cobblestone', shore: 'gravel', colors: { ground: '#5a5048', rock: '#4a4040', shore: '#3a3634', horizon: '#b8a8a0' }, tree: 'bare', leaves: '#607b38', bark: '#6a5a50', style: 'ridges', edge: 'sea' },
  spooky: { ground: 'grass', rock: 'mossy-rock', path: 'gravel', shore: 'gravel', colors: { ground: '#5a6448', rock: '#7a8078', horizon: '#6a7080', water: '#2a3a3a' }, tree: 'bare', leaves: '#607b38', bark: '#5a5050', style: 'terraces', edge: 'rim' },
  alien: { ground: 'sand', rock: 'ice', path: 'gravel', shore: 'sand', colors: { ground: '#b890f0', rock: '#60e0c8', path: '#c0a0ff', horizon: '#c8b0f0', water: '#30d0b0' }, tree: 'broadleaf', leaves: '#ff6ad8', bark: '#8060c0', style: 'hills', edge: 'drop' }
} satisfies Record<string, TerrainTheme>

export type TerrainThemeName = keyof typeof TERRAIN_THEMES

export const TERRAIN_THEME_NAMES = Object.keys(TERRAIN_THEMES) as TerrainThemeName[]

export function terrainTheme(name: string | undefined): TerrainTheme | null {
  if (name === undefined) return null
  if (!Object.prototype.hasOwnProperty.call(TERRAIN_THEMES, name)) throw new Error(`theme is one of ${Object.keys(TERRAIN_THEMES).join(', ')}, not ${name}.`)
  return TERRAIN_THEMES[name as TerrainThemeName]
}
