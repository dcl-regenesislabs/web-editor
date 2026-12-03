// Where the app keeps the resources it ships and the ones it accumulates.
// Every one of these has the same shape: packaged builds read from
// process.resourcesPath, an unpackaged run reads from the repo (where __dirname
// is dist/ at runtime, so the folder sits one level up).
import { app } from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import { type LibraryDirs } from './prefab-library'

function shippedDir(name: string): string {
  const candidates = [
    ...(app.isPackaged ? [path.join(process.resourcesPath, name)] : []),
    path.resolve(__dirname, '..', name),
    path.resolve(__dirname, name)
  ]
  return candidates.find((c) => fs.existsSync(c)) ?? candidates[0]
}

// Bundled scene starters (a packaged app ships them in resources — createScene's
// cpSync can't read asar).
export function templatesDir(): string {
  return shippedDir('templates')
}

// The prefab library's two trees: read-only builtins ship next to the scene
// templates; the user's own library lives in userData so it survives updates
// and spans every project.
export function prefabLibraryDirs(): LibraryDirs {
  return {
    user: path.join(app.getPath('userData'), 'prefabs'),
    builtin: shippedDir('prefabs')
  }
}

// The editor's own AI skills, kept next to the web service's SDK skills bundle
// in the repo so both assistants read the same files.
export function editorSkillsDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'editor-skills') : path.resolve(__dirname, '..', '..', 'service', 'skills')
}

// The shared sound library (Kenney CC0 mp3s) the game-sounds skill copies from.
export function soundLibraryDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'sounds') : path.resolve(__dirname, '..', '..', 'ui', 'src', 'sounds')
}

// The shared surface materials (jpg) buildModel copies into a project.
export function materialLibraryDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'materials') : path.resolve(__dirname, '..', '..', 'ui', 'src', 'three', 'materials')
}

// The icon catalog findIcons searches and addIcon copies from (icons.index.json + icons.pack).
export function iconLibraryDir(): string {
  return app.isPackaged ? path.join(process.resourcesPath, 'icons') : path.resolve(__dirname, '..', '..', 'ui', 'src', 'icon-library')
}

// A library file by the path the editor names it (materials/T_Stone_D.jpg, sounds/coin.mp3,
// icons/icons.pack), or null for anything else: the page can ask for these and nothing more.
export function libraryFilePath(file: string): string | null {
  const icons = /^icons\/(icons\.index\.json|icons\.pack)$/.exec(file)
  if (icons !== null) return path.join(iconLibraryDir(), icons[1])
  const material = /^materials\/(T_[A-Za-z]+_(?:[DN]\.jpg|RM\.png))$/.exec(file)
  if (material !== null) return path.join(materialLibraryDir(), material[1])
  const sound = /^sounds\/([a-z-]+\.mp3)$/.exec(file)
  return sound === null ? null : path.join(soundLibraryDir(), sound[1])
}

export function prefabStagingRoot(): string {
  return path.join(app.getPath('userData'), 'prefab-imports')
}
