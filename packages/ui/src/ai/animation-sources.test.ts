import { afterEach, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createAssetRequests } from './assets'
import { setLibraryBytes } from './library-bytes'
import { state } from '@scene/state'

vi.mock('@scene/state', () => ({ state: { frozen: true } }))
vi.mock('./edit-mode', () => ({ needEditMode: async () => {} }))
vi.mock('../prefabs/library', () => ({ listLibrary: vi.fn(), copyLibraryPrefabIntoProject: vi.fn() }))

const SHIPPED = fileURLToPath(new URL('../../../kit/animations/', import.meta.url))
const unused = () => Promise.reject(new Error('unused'))

function setup(animation: (filename: string) => Promise<Uint8Array<ArrayBuffer>>) {
  const files = new Map<string, Uint8Array>()
  const write = vi.fn(async (path: string, bytes: Uint8Array) => { files.set(path, bytes) })
  setLibraryBytes({ material: unused, sound: unused, iconIndex: unused, iconBlock: unused, animation: vi.fn(animation) })
  const assets = createAssetRequests({ files: () => files, write })
  return { files, write, run: (request: Record<string, unknown>) => assets(request, new AbortController().signal) }
}

afterEach(() => { state.frozen = true })

it('answers a built-in with the call that plays it, writing nothing, even during Play', async () => {
  const { run, write } = setup(unused)
  const found = await run({ action: 'search_animations', query: 'knocked out' }) as { results: Array<Record<string, unknown>> }
  expect(found.results[0]).toMatchObject({
    ref: 'builtin:knockOut', source: 'built-in', importable: false,
    play: "triggerEmote({ predefinedEmote: 'knockOut' })", requiredPermission: 'ALLOW_TO_TRIGGER_AVATAR_EMOTE'
  })
  state.frozen = false
  expect(await run({ action: 'import_animation', ref: 'builtin:knockOut' })).toMatchObject({
    builtIn: true, play: "triggerEmote({ predefinedEmote: 'knockOut' })", requiredPermission: 'ALLOW_TO_TRIGGER_AVATAR_EMOTE'
  })
  expect(write).not.toHaveBeenCalled()
})

it('imports a clip the editor ships from its own library, held to the catalog hash', async () => {
  const { run, files } = setup(async (filename) => new Uint8Array(fs.readFileSync(`${SHIPPED}${filename}`)))
  expect(await run({ action: 'search_animations', query: 'swim' })).toMatchObject({
    results: expect.arrayContaining([expect.objectContaining({ ref: 'editor:swim', importable: true })])
  })
  expect(await run({ action: 'import_animation', ref: 'editor:swim' })).toMatchObject({ path: 'animations/swim_emote.glb', reused: false, clips: ['Swim_Avatar'] })
  expect(files.get('animations/swim_emote.glb')?.length).toBe(fs.statSync(`${SHIPPED}swim_emote.glb`).size)
})

it('refuses library bytes that differ from the catalog before writing', async () => {
  const { run, write } = setup(async () => new Uint8Array([1, 2, 3]))
  await expect(run({ action: 'import_animation', ref: 'editor:swim' })).rejects.toThrow('hash')
  expect(write).not.toHaveBeenCalled()
})

it('says so when nothing matches instead of answering an empty page alone', async () => {
  const { run } = setup(unused)
  expect(await run({ action: 'search_animations', query: 'zzzz' })).toMatchObject({ total: 0, note: expect.stringContaining('other words') })
})
