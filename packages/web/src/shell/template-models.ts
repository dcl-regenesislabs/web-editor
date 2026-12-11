// A new scene's files: the template's text from the bundle, and its prebuilt models with the shared material images
// they point at, fetched from beside it, so a new Blank scene opens on its meadow instead of building it.
import { inspectModel } from '@ui/model-info'
import { templateFiles } from './bundled'
import { libraryBytes } from '../ai/library-files'
import { publishedFiles } from '../workers'

export async function newSceneFiles(id: string): Promise<Map<string, Uint8Array>> {
  const folder = `templates/${id}/`
  const files = templateFiles(id)
  for (const file of publishedFiles(folder)) {
    const path = file.slice(folder.length)
    const bytes = await libraryBytes(file)
    files.set(path, bytes)
    const beside = path.slice(0, path.lastIndexOf('/') + 1)
    for (const uri of inspectModel(bytes).sharedImages) files.set(`${beside}${uri}`, await libraryBytes(uri))
  }
  return files
}
