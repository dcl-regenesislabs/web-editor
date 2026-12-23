// An Own UI Theme style's pictures, baked in the editor from its recipe (the UI Theme's Own Style settings) with the
// same drawing as the built-in styles (ui-style-bake.ts). They are named by the recipe (own-<id>-<piece>.png), so a
// recipe that changes bakes new files rather than rewriting ones a running scene may still be drawing, and the
// previous recipe's files are removed. Runs with the generate pass, after every composite write and at open.
import type { Snapshot } from '@scene/state'
import { dataLayerRemoveFiles, dataLayerSaveFileBytes } from '../engine/datalayer'
import { themeSettings } from '../engine/theme-preview'
import { recipeArt, stylePieces, uiStylePicture, UI_STYLE_DIR, type UiStyleRecipe } from '../../../kit/runtime-modules/pure/uiTheme'
import { bakeStyle, recipePalette, type BakeSources } from './ui-style-bake'
import { UI_STYLE_SOURCES } from './ui-style-sources'

const OWN_PICTURE = new RegExp(`^${UI_STYLE_DIR}/own-[0-9a-f]{8}-[a-z]+\\.png$`)

/** The scene paths an Own style's recipe draws with. */
export function ownStylePictures(recipe: UiStyleRecipe): string[] {
  const art = recipeArt(recipe)
  return stylePieces(art).map((piece) => uiStylePicture(art, piece))
}

/** What a project needs for its Own style: the pictures to bake, and an earlier recipe's to remove. */
export function ownStylePlan(snapshot: Snapshot, files: string[]): { recipe?: UiStyleRecipe; missing: string[]; stale: string[] } {
  const settings = themeSettings(snapshot)
  const recipe = settings?.style === 'Own' ? settings.recipe : undefined
  const wanted = recipe === undefined ? [] : ownStylePictures(recipe)
  return {
    ...(recipe !== undefined ? { recipe } : {}),
    missing: wanted.filter((path) => !files.includes(path)),
    stale: files.filter((path) => OWN_PICTURE.test(path) && !wanted.includes(path))
  }
}

function loadImage(base64: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('a UI style source did not decode'))
    image.src = `data:image/png;base64,${base64}`
  })
}

// a drawn style's lost pieces are baked from its colours, a shield as a plain window; its emblem and the parts of its
// window's shape have nothing to be baked from, so they are left clear
const CLEAR_PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII='

const CLEAR_PIECES = ['emblem', 'roller', 'chain', 'left', 'right', 'coin', 'life', 'gold', 'silver', 'bronze']
const STAND_INS: Record<string, string> = { shield: 'frame', award: 'frame', timer: 'chip', bar: 'chip', heading: 'chip', fill: 'button' }

let sources: Promise<BakeSources> | null = null
async function loadSources(): Promise<BakeSources> {
  const entries = await Promise.all(Object.entries(UI_STYLE_SOURCES).map(async ([key, base64]) => [key, await loadImage(base64)] as const))
  return Object.fromEntries(entries) as unknown as BakeSources
}

function bytesOf(dataUrl: string): Uint8Array {
  return Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), (c) => c.charCodeAt(0))
}

/** Bakes the placed Own style's missing pictures and removes an earlier recipe's; returns the paths written. */
export async function ensureOwnUiStyle(snapshot: Snapshot, files: string[]): Promise<string[]> {
  const plan = ownStylePlan(snapshot, files)
  if (plan.stale.length > 0) await dataLayerRemoveFiles(plan.stale)
  if (plan.recipe === undefined || plan.missing.length === 0) return []
  sources ??= loadSources()
  const art = recipeArt(plan.recipe)
  // beside a drawn style's other pieces the plain shape would look unfinished: a full one in the same colours stands in
  const shape = plan.recipe.drawing !== undefined && plan.recipe.shape === 'Decentraland' ? 'Cozy' : plan.recipe.shape
  const baked = bakeStyle(await sources, shape, recipePalette(plan.recipe), art.heading === 'ribbon')
  const written: string[] = []
  for (const path of plan.missing) {
    const piece = path.slice(`${UI_STYLE_DIR}/${art.name}-`.length, -'.png'.length)
    const url = CLEAR_PIECES.includes(piece) ? CLEAR_PIXEL : baked[STAND_INS[piece] ?? piece]
    if (url === undefined) continue
    await dataLayerSaveFileBytes(path, bytesOf(url))
    written.push(path)
  }
  return written
}
