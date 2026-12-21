// The action-icon PNGs a scene's touch buttons and HUD hints draw (runtime-modules/actionIcons.tsx), and the
// UI Theme styles' frames, buttons, chips and close buttons (runtime-modules/pure/uiTheme.ts).
//
// A texture has to be a file in the scene, so these travel the way the runtime modules do, but only into
// a project whose runtime holds the module that draws them: a scene that never names an icon ships none. Written
// only where no file stands, so a creator who redraws one keeps theirs. Sources and the scripts that render
// them: packages/kit/runtime-assets/, scripts/build-action-icons.mjs, scripts/build-ui-styles.mjs.
import { dataLayerSaveFileBytes } from '../engine/datalayer'
import { ACTION_ICON_PNGS } from './action-icon-data'
import { UI_STYLE_PNGS } from './ui-style-data'

export const ACTION_ICONS_MODULE = 'actionIcons.tsx'
export const ACTION_ICON_DIR = 'assets/images/action-icons'
export const UI_THEME_MODULE = 'uiTheme.ts'
export const UI_STYLE_DIR = 'assets/images/ui-styles'

const decode = (pngs: Record<string, string>): Record<string, Uint8Array> =>
  Object.fromEntries(Object.entries(pngs).map(([name, base64]) => [name, Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]))
const ICONS = decode(ACTION_ICON_PNGS)
const STYLES = decode(UI_STYLE_PNGS)

/** The shipped icon files, by file name. */
export function actionIconFiles(): Record<string, Uint8Array> {
  return ICONS
}

/** The shipped UI style pictures, by file name. */
export function uiStyleFiles(): Record<string, Uint8Array> {
  return STYLES
}

function shipped(runtimeModules: string[]): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {}
  if (runtimeModules.includes(ACTION_ICONS_MODULE)) for (const [name, bytes] of Object.entries(ICONS)) files[`${ACTION_ICON_DIR}/${name}`] = bytes
  if (runtimeModules.includes(UI_THEME_MODULE)) for (const [name, bytes] of Object.entries(STYLES)) files[`${UI_STYLE_DIR}/${name}`] = bytes
  return files
}

/** The pictures a project's runtime needs and lacks, as scene paths. */
export function missingActionIcons(runtimeModules: string[], files: string[]): string[] {
  const present = new Set(files)
  return Object.keys(shipped(runtimeModules)).sort().filter((path) => !present.has(path))
}

/** Writes the pictures the project lacks; returns the paths written. */
export async function vendorActionIcons(runtimeModules: string[], files: string[]): Promise<string[]> {
  const all = shipped(runtimeModules)
  const missing = missingActionIcons(runtimeModules, files)
  for (const path of missing) await dataLayerSaveFileBytes(path, all[path])
  return missing
}
