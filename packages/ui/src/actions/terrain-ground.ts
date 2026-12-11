import type { Rect } from '../features/editor/scene-check-space'
import { modelSlug } from '@dcl-editor/contract'
import { TERRAIN_THEMES, type TerrainThemeName } from '../three/terrain-themes'

export const TERRAIN_THEME_NAMES = Object.keys(TERRAIN_THEMES) as TerrainThemeName[]

// a broadleaf tree is about 2,800 triangles; more than this puts a big scene's ground over the model limit
const MAX_TREES = 24
const MAX_BOULDERS = 30

export interface Ground {
  corner: { x: number; z: number }
  size: [number, number]
}

/** The rectangle around every parcel: the terrain covers it all and the engine hides what falls outside. */
export function groundFor(rects: Rect[]): Ground {
  const x0 = Math.min(...rects.map((r) => r.x0))
  const z0 = Math.min(...rects.map((r) => r.z0))
  const x1 = Math.max(...rects.map((r) => r.x1))
  const z1 = Math.max(...rects.map((r) => r.z1))
  return { corner: { x: x0, z: z0 }, size: [x1 - x0, z1 - z0] }
}

export function terrainScript(theme: TerrainThemeName, [width, depth]: [number, number], seed: number): string {
  const area = width * depth
  const trees = Math.min(MAX_TREES, Math.round(area / 250))
  const boulders = Math.min(MAX_BOULDERS, Math.round(area / 400))
  // the default 12 m rim walls a small scene in like a pit; only a big one has room for it
  const short = Math.min(width, depth)
  const rim = `rim: { height: ${Math.min(12, Math.max(5, Math.round(short / 4.5)))}, width: ${Math.min(10, Math.round(short / 6))} }`
  return [
    `// Ground for the whole scene, from the Terrain card. Edit it and build it again: areas, paths,`,
    `// features and every other option are in the world-building guide.`,
    `const t = addons.terrain({ size: [${width}, ${depth}], seed: ${seed}, theme: '${theme}', trees: ${trees}, boulders: ${boulders}, ${rim}, sea: { water: false } })`,
    `root.add(t.group)`,
    `// the Sea prefab placed beside the terrain covers this water`,
    `if (t.sea) addons.note(JSON.stringify(t.sea))`,
    ''
  ].join('\n')
}

/** The first of Terrain, Terrain 2, … whose model script is not on disk, so a click never overwrites a script. */
export function freeTerrainName(files: string[]): string {
  const taken = new Set(files)
  for (let n = 1; ; n++) {
    const name = n === 1 ? 'Terrain' : `Terrain ${n}`
    if (!taken.has(`models/src/${modelSlug(name)}.js`)) return name
  }
}
