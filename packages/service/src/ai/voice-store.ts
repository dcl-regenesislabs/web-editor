import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { isSavedVoiceId } from './sounds.ts'

export interface ProjectVoices {
  save(key: string, id: string): Promise<void>
  read(key: string): Promise<string>
}

export interface VoiceStore {
  forProject(wallet: string, projectId: string): ProjectVoices
}

export function createVoiceStore(root: string): VoiceStore {
  return {
    forProject(wallet, projectId) {
      if (!wallet || !projectId) throw new Error('Missing voice owner or project.')
      function path(key: string) {
        if (typeof key !== 'string' || !/^[a-f0-9]{32}$/.test(key)) throw new Error('Invalid voice reference.')
        const scope = JSON.stringify([wallet.toLowerCase(), projectId, key])
        return join(root, createHash('sha256').update(scope).digest('hex'))
      }
      return {
        async save(key, id) {
          const file = path(key)
          if (!isSavedVoiceId(id)) throw new Error('Invalid saved voice.')
          try {
            await mkdir(root, { recursive: true, mode: 0o700 })
            await writeFile(file, JSON.stringify(id), { flag: 'wx', mode: 0o600, flush: true })
          } catch {
            throw new Error('Could not store the voice reference.')
          }
        },
        async read(key) {
          const file = path(key)
          let id: unknown
          try {
            id = JSON.parse(await readFile(file, 'utf8'))
          } catch {
            throw new Error('Saved voice unavailable.')
          }
          if (!isSavedVoiceId(id)) throw new Error('Saved voice unavailable.')
          return id
        }
      }
    }
  }
}
