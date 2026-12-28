// The scene_request types that carry an image model's pictures: the scene thumbnail, a drawn UI style's sheet, a Living HUD's and a Home Screen's.
import { announceThumbnail, announceThumbnailUsed } from '../features/ai/built-thumbnails'
import { invalidateSceneCheckCache } from '../features/editor/scene-check-context'
import { dataLayerListFiles, dataLayerReadFile, dataLayerReadFileBytes, dataLayerSaveFileBytes } from '../engine/datalayer'
import type { SceneSettingsEditor } from './scene'
import { readThumbnail, saveThumbnail, THUMBNAIL_VERSION, thumbnailPath } from './thumbnail'
import { checkHomeSheet, saveHomeScreen } from './home-sheet'
import { checkLivingSheet, saveLivingHud } from './living-sheet'
import { saveUiHud, uiHudTemplate } from './ui-hud-sheet'
import { saveUiSheet, uiSheetTemplate } from './ui-sheet'

const TYPES = ['saveThumbnail', 'readThumbnail', 'useThumbnail', 'uiSheetTemplate', 'saveUiStyle', 'uiHudTemplate', 'saveUiHud', 'checkLivingSheet', 'saveLivingHud', 'checkHomeSheet', 'saveHomeScreen']
export const isPictureRequest = (type: unknown): boolean => typeof type === 'string' && TYPES.includes(type)

export async function pictureRequest(request: Record<string, unknown>, signal: AbortSignal, settings?: SceneSettingsEditor): Promise<unknown> {
  if (request.type === 'saveThumbnail') {
    if (settings === undefined) throw new Error('The thumbnail cannot be saved here.')
    const saved = await saveThumbnail(request, {
      files: () => dataLayerListFiles(),
      save: dataLayerSaveFileBytes,
      setThumbnail: (path) => settings({ thumbnailPath: path })
    }, signal)
    invalidateSceneCheckCache()
    announceThumbnail({ path: saved.path, version: saved.version })
    return saved
  }
  if (request.type === 'uiSheetTemplate') return uiSheetTemplate(request.window)
  if (request.type === 'saveUiStyle') return saveUiSheet(request, dataLayerSaveFileBytes, signal)
  if (request.type === 'uiHudTemplate') return uiHudTemplate()
  if (request.type === 'saveUiHud') return saveUiHud(request, dataLayerSaveFileBytes, signal)
  if (request.type === 'checkLivingSheet') return checkLivingSheet(request)
  if (request.type === 'saveLivingHud') return saveLivingHud(request, dataLayerSaveFileBytes, signal)
  if (request.type === 'checkHomeSheet') return checkHomeSheet(request)
  if (request.type === 'saveHomeScreen') return saveHomeScreen(request, dataLayerSaveFileBytes, signal)
  if (request.type === 'readThumbnail') return readThumbnail(await dataLayerReadFile('scene.json'), dataLayerReadFileBytes)
  if (request.type === 'useThumbnail') {
    if (settings === undefined) throw new Error('The thumbnail cannot be changed here.')
    if (typeof request.version !== 'number' || !Number.isInteger(request.version)) throw new Error('useThumbnail needs the version number.')
    const path = thumbnailPath(request.version)
    if (!THUMBNAIL_VERSION.test(path) || !(await dataLayerReadFileBytes(path).then(() => true, () => false))) {
      throw new Error(`There is no thumbnail version ${request.version}.`)
    }
    await settings({ thumbnailPath: path })
    invalidateSceneCheckCache()
    announceThumbnailUsed(path)
    return { path, version: request.version }
  }
  throw new Error(`Unknown picture request: ${String(request.type)}`)
}
