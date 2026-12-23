import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { state } from '@scene/state'
import { createAssetRequests } from '@ui/ai/assets'
import { clearLaunchParams, setLaunchParams } from '@ui/boot/launch-params'
import { probeDataLayer, setDataLayerClient } from '@ui/engine/datalayer'
import { sri, writePrefabCatalog } from '../../scripts/prefab-catalog.mjs'
import { memoryProfile } from '../store/memory-backend'
import { ProjectStore } from '../store/project-store'
import { createBuiltinPrefabs } from './builtin-prefabs'
import { type ProjectFiles, createPrefabLibrary } from './prefab-library'

// the import asks for edit mode through the editor's Play controls, which need a page
vi.mock('@ui/ai/edit-mode', () => ({ needEditMode: async () => {} }))

const BUILTINS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../kit/prefabs')
const MASTERS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../kit/runtime-modules')
const BASE = 'https://cdn.example/editor/'
const dist = mkdtempSync(path.join(tmpdir(), 'dcl-editor-prefabs-'))
afterAll(() => rmSync(dist, { recursive: true, force: true }))
const catalog = writePrefabCatalog(BUILTINS, dist)
const text = (value: string): Uint8Array => new TextEncoder().encode(value)

// what the browser does with `integrity`: the bytes served must match it
async function load(url: string, integrity: string): Promise<Response> {
  const bytes = readFileSync(path.join(dist, ...decodeURIComponent(url.slice(BASE.length)).split('/')))
  if (sri(bytes) !== integrity) throw new TypeError('Failed to fetch')
  return new Response(bytes)
}

async function openProject() {
  const store = new ProjectStore(memoryProfile())
  const { id } = await store.create('Scene', [['scene.json', text('{}')]])
  const files = await store.readAll(id)
  const project: ProjectFiles = {
    files: () => files,
    write: async (file, bytes) => {
      await store.write(id, file, bytes)
      files.set(file, bytes)
    },
    remove: async (file) => {
      await store.remove(id, file)
      files.delete(file)
    }
  }
  return { store, id, project }
}

it('merges every model recipe into the catalog the release ships', () => {
  const recipes = JSON.parse(readFileSync(path.join(BUILTINS, '../model-recipes.json'), 'utf8')) as Parameters<typeof writePrefabCatalog>[2] & Array<{ slug: string }>
  const out = mkdtempSync(path.join(tmpdir(), 'dcl-editor-recipes-'))
  try {
    const { file } = writePrefabCatalog(BUILTINS, out, recipes)
    const shipped = JSON.parse(readFileSync(path.join(out, file), 'utf8')) as Array<{ name: string; recipe?: unknown }>
    expect(recipes.length).toBeGreaterThan(0)
    expect(shipped.filter((entry) => entry.recipe !== undefined).map((entry) => entry.name)).toEqual(recipes.map((recipe) => recipe.slug))
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
})

describe('the built-in prefabs on the web', () => {
  const library = createPrefabLibrary({ builtin: createBuiltinPrefabs(BASE, catalog.integrity, load), user: () => null })

  it('lists a built-in and copies it into the project store once', async () => {
    const listed = await library.list()
    const health = listed.find((entry) => entry.ref === 'builtin:health-respawn')
    expect(health).toMatchObject({ scope: 'builtin', thumbnail: expect.stringMatching(/^data:image\/png;base64,/) })
    expect(JSON.parse(health?.data ?? '{}')).toMatchObject({ name: 'Health & Respawn' })

    const { store, id, project } = await openProject()
    expect(await library.copyIn('builtin:health-respawn', project)).toEqual({ folder: 'custom/health_respawn', name: 'Health & Respawn', reused: false })
    expect(await store.paths(id)).toEqual(
      expect.arrayContaining(['custom/health_respawn/data.json', 'custom/health_respawn/composite.json', 'custom/health_respawn/scripts/pure/health.ts'])
    )
    const script = new TextDecoder().decode(await store.read(id, 'custom/health_respawn/scripts/health.ts'))
    expect(script).toContain("from '../../../src/scripts/runtime/game'")

    expect(await library.copyIn('builtin:health-respawn', project)).toEqual({ folder: 'custom/health_respawn', name: 'Health & Respawn', reused: true })
  })

  it("refuses a built-in file that is not the one this editor shipped", async () => {
    const tampered = createPrefabLibrary({
      builtin: createBuiltinPrefabs(BASE, catalog.integrity, async (url, integrity) =>
        url.endsWith('.ts') ? Promise.reject(new TypeError('Failed to fetch')) : load(url, integrity)
      ),
      user: () => null
    })
    const { store, id, project } = await openProject()
    await expect(tampered.copyIn('builtin:health-respawn', project)).rejects.toThrow()
    expect(await store.paths(id)).toEqual(['scene.json'])
  })

  it('updates a copy in place: keeps what the creator added, drops what the last master shipped', async () => {
    const { store, id, project } = await openProject()
    const { folder } = (await library.copyIn('builtin:trigger-zone', project)) ?? { folder: '' }
    await project.write(`${folder}/notes.md`, text('mine'))
    await project.write(`${folder}/scripts/retired.ts`, text('old'))
    await project.write(`${folder}/.origin-hashes.json`, text(JSON.stringify({ 'data.json': 'x', 'scripts/retired.ts': 'y' })))

    expect(await library.updateCopy('builtin:trigger-zone', project)).toBe(folder)
    const paths = await store.paths(id)
    expect(paths).toContain(`${folder}/notes.md`)
    expect(paths).not.toContain(`${folder}/scripts/retired.ts`)
  })

  describe('imported by the assistant', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
      setDataLayerClient(null)
      clearLaunchParams()
      state.frozen = false
    })

    it('leaves the runtime its scripts use in src/scripts/runtime/ and lists it in the answer', async () => {
      const { id, project } = await openProject()
      const files = project.files()
      vi.stubGlobal('window', {
        location: { search: '' },
        editorShell: { prefabLibraryList: () => library.list(), prefabLibraryCopyIn: (ref: string) => library.copyIn(ref, project) }
      })
      setLaunchParams(new URLSearchParams({ project: id }))
      setDataLayerClient({
        saveFile: ({ path: file, content }) => project.write(file, content),
        getFile: async ({ path: file }) => {
          const content = files.get(file)
          if (content === undefined) throw new Error(`no such file: ${file}`)
          return { content }
        },
        removeFiles: async () => ({ success: [], failed: [] }),
        getFilesSizes: async () => ({ files: [...files.keys()].map((file) => ({ path: file })) })
      })
      await probeDataLayer()
      state.frozen = true

      const answer = await createAssetRequests({ files: project.files, write: (file, bytes) => project.write(file, bytes) })({ action: 'import_prefab', ref: 'builtin:work-station' }, new AbortController().signal)

      expect(answer).toMatchObject({ folder: 'custom/work_station', modules: expect.arrayContaining(['src/scripts/runtime/carry.ts']) })
      // the prefab's script imports carry, not game: game.ts here means carry's own imports came along
      for (const module of ['carry.ts', 'game.ts']) {
        expect(new TextDecoder().decode(files.get(`src/scripts/runtime/${module}`))).toBe(readFileSync(path.join(MASTERS, module), 'utf8'))
      }
    })
  })
})
