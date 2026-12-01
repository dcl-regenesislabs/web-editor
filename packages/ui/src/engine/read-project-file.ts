import { dataLayerListFiles, dataLayerReadFileBytes } from './datalayer'

export async function readOptionalProjectFile(path: string): Promise<Uint8Array | undefined> {
  try {
    return await dataLayerReadFileBytes(path)
  } catch (error) {
    if ((await dataLayerListFiles()).includes(path)) throw error
    return undefined
  }
}
