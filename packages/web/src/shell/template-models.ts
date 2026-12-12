// A new scene's files: the Blank starter's text from the bundle, and its prebuilt meadow with the shared material
// images it points at, fetched from beside it, so a new scene opens on its ground instead of building it.
import { inspectModel } from '@ui/model-info'
import { blankFiles } from './bundled'
import { libraryBytes } from '../ai/library-files'
import { publishedFiles } from '../workers'

const FOLDER = 'templates/blank/'

export async function newSceneFiles(): Promise<Map<string, Uint8Array>> {
  const files = blankFiles()
  for (const file of publishedFiles(FOLDER)) {
    const path = file.slice(FOLDER.length)
    const bytes = await libraryBytes(file)
    files.set(path, bytes)
    const beside = path.slice(0, path.lastIndexOf('/') + 1)
    for (const uri of inspectModel(bytes).sharedImages) files.set(`${beside}${uri}`, await libraryBytes(uri))
  }
  return files
}
