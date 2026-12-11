import type { Rect } from '../features/editor/scene-check-space'
import { modelSlug } from '@dcl-editor/contract'
import { generatedModelPath } from '../ai/generated-model-path'
import type { TerrainEdge } from '../three/model-terrain'
import { TERRAIN_THEMES, type TerrainThemeName } from '../three/terrain-themes'

// a broadleaf tree is about 2,300 triangles; more than this puts a big scene's ground over the model limit
const MAX_TREES = 24
const MAX_BOULDERS = 30

// The first line carries a fingerprint of the rest. Untouched means the rest still matches it, so a terrain an
// older card wrote stays rebuildable after the card's output changes, and any edit below it keeps the script.
const CARD_MARK = /^\/\/ Ground for the whole scene, from the Terrain card \(([0-9a-f]{8})\)\./

function fingerprint(text: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export const TERRAIN_NAME = 'Terrain'

export const TERRAIN_SCRIPT = 'models/src/terrain.js'

// The Blank template's ground, built into TERRAIN_SCRIPT the first time the scene opens; the file is then
// removed, so deleting that ground later never brings it back.
export const STARTER_SCRIPT = 'models/src/starter-ground.js'

export const TERRAIN_SEA = 'Terrain Sea'

/** Whether an entity shows a terrain the card built, so a click can rebuild it rather than take over another entity. */
export function cardTerrainModel(gltf: unknown): boolean {
  const model = typeof gltf === 'object' && gltf !== null && 'src' in gltf && typeof gltf.src === 'string' ? generatedModelPath(gltf.src) : null
  return model !== null && /^terrain(-\d+)?$/.test(model.slug)
}

/** A script the card wrote and nobody edited since: a theme click may rebuild it in place. */
export function cardTerrain(script: string, files: string[]): boolean {
  const newline = script.indexOf('\n')
  const mark = CARD_MARK.exec(script.slice(0, newline))
  return files.includes(TERRAIN_SCRIPT) && newline > 0 && mark !== null && mark[1] === fingerprint(script.slice(newline + 1))
}

// land stands clear of a sea, and a drop needs height to fall from (model-terrain's floor)
const MIDDLE_HEIGHT = { sea: 4, drop: 3, rim: 0, open: 0 } satisfies Record<TerrainEdge, number>

/** The flat middle every card terrain keeps for the game, at a height a spawn point can stand on. */
function middleOf(theme: TerrainThemeName, [width, depth]: [number, number]): { x: number; z: number; radius: number; height: number } {
  return { x: width / 2, z: depth / 2, radius: Math.round(Math.min(width, depth) / 5), height: MIDDLE_HEIGHT[TERRAIN_THEMES[theme].edge] }
}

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
  const middle = middleOf(theme, [width, depth])
  const body = [
    `// Edit it and build it again: areas, paths, features and every other option are in the world-building guide.`,
    `const t = addons.terrain({ size: [${width}, ${depth}], seed: ${seed}, theme: '${theme}', trees: ${trees}, boulders: ${boulders}, ${rim}, sea: { water: false },`,
    `  areas: [{ name: 'Middle', x: ${middle.x}, z: ${middle.z}, radius: ${middle.radius}, height: ${middle.height} }] })`,
    `root.add(t.group)`,
    `// the Sea prefab placed beside the terrain covers this water`,
    `if (t.sea) addons.note(JSON.stringify(t.sea))`,
    ''
  ].join('\n')
  return `// Ground for the whole scene, from the Terrain card (${fingerprint(body)}).\n${body}`
}

/** The first of Terrain, Terrain 2, … whose model script is not on disk, so a click never overwrites a script. */
export function freeTerrainName(files: string[]): string {
  const taken = new Set(files)
  for (let n = 1; ; n++) {
    const name = n === 1 ? TERRAIN_NAME : `${TERRAIN_NAME} ${n}`
    if (!taken.has(`models/src/${modelSlug(name)}.js`)) return name
  }
}
