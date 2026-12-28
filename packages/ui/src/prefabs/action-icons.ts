// The action-icon PNGs a scene's touch buttons and HUD hints draw (runtime-modules/actionIcons.tsx), and the
// UI Theme styles' frames, buttons, chips and close buttons (runtime-modules/pure/uiTheme.ts).
//
// A texture has to be a file in the scene, so these travel the way the runtime modules do, but only into
// a project whose runtime holds the module that draws them: a scene that never names an icon ships none, and the style
// pictures go only with a placed UI Theme (the runtime holds uiTheme.ts for any kit UI, styled or not). An icon is
// written only where no file stands, so a creator who redraws one keeps theirs. The style pictures are the kit's
// own art, like the modules: a copy that differs from this build's is rewritten once per connection
// (refreshUiStylePictures), or a UI Theme update would carry new code drawing old pictures. Sources and the scripts that render
// them: packages/kit/runtime-assets/, scripts/build-action-icons.mjs, scripts/build-ui-styles.mjs.
import { BURST_TEXTURES } from '../../../kit/runtime-modules/pure/juicePresets'
import { dataLayerReadFileBytes, dataLayerSaveFileBytes } from '../engine/datalayer'
import { ACTION_ICON_PNGS, PARTICLE_PNGS } from './action-icon-data'
import { UI_STYLE_PNGS } from './ui-style-data'
import { PREFAB_ROOT_DIR } from './format'

export const ACTION_ICONS_MODULE = 'actionIcons.tsx'
export const ACTION_ICON_DIR = 'assets/images/action-icons'
export const UI_THEME_MODULE = 'uiTheme.ts'
export const UI_STYLE_DIR = 'assets/images/ui-styles'

const decode = (pngs: Record<string, string>): Record<string, Uint8Array> =>
  Object.fromEntries(Object.entries(pngs).map(([name, base64]) => [name, Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]))
const ICONS = decode(ACTION_ICON_PNGS)
const STYLES = decode(UI_STYLE_PNGS)
const BURSTS = decode({
  [BURST_TEXTURES.glow]: PARTICLE_PNGS.glow,
  [BURST_TEXTURES.mist]: PARTICLE_PNGS.mist
})

/** The shipped icon files, by file name. */
export function actionIconFiles(): Record<string, Uint8Array> {
  return ICONS
}

/** The shipped UI style pictures, by file name. */
export function uiStyleFiles(): Record<string, Uint8Array> {
  return STYLES
}

// the UI Theme prefab's script, as placement copies it into the project
const UI_THEME_SCRIPT = new RegExp(`^${PREFAB_ROOT_DIR}/[^/]+/scripts/ui-theme\\.ts$`)

/** Whether the project holds a placed UI Theme, the one thing that picks a style. */
export function hasUiTheme(files: string[]): boolean {
  return files.some((path) => UI_THEME_SCRIPT.test(path))
}

function shipped(runtimeModules: string[], files: string[]): Record<string, Uint8Array> {
  const out: Record<string, Uint8Array> = {}
  if (runtimeModules.includes('juice.ts')) Object.assign(out, BURSTS)
  if (runtimeModules.includes(ACTION_ICONS_MODULE)) for (const [name, bytes] of Object.entries(ICONS)) out[`${ACTION_ICON_DIR}/${name}`] = bytes
  if (runtimeModules.includes(UI_THEME_MODULE) && hasUiTheme(files)) for (const [name, bytes] of Object.entries(STYLES)) out[`${UI_STYLE_DIR}/${name}`] = bytes
  return out
}

/** The pictures a project's runtime needs and lacks, as scene paths. */
export function missingActionIcons(runtimeModules: string[], files: string[]): string[] {
  const present = new Set(files)
  return Object.keys(shipped(runtimeModules, files)).sort().filter((path) => !present.has(path))
}

/** Writes the pictures the project lacks; returns the paths written. */
export async function vendorActionIcons(runtimeModules: string[], files: string[]): Promise<string[]> {
  const all = shipped(runtimeModules, files)
  const missing = missingActionIcons(runtimeModules, files)
  for (const path of missing) await dataLayerSaveFileBytes(path, all[path])
  return missing
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i])

/** Rewrites the project's UI style pictures that differ from this build's; returns the paths written. */
export async function refreshUiStylePictures(files: string[]): Promise<string[]> {
  const written: string[] = []
  for (const [name, bytes] of Object.entries(STYLES)) {
    const path = `${UI_STYLE_DIR}/${name}`
    if (!files.includes(path)) continue
    if (sameBytes(await dataLayerReadFileBytes(path), bytes)) continue
    await dataLayerSaveFileBytes(path, bytes)
    written.push(path)
  }
  return written
}
