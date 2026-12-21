import { expect, it, onTestFinished, vi } from 'vitest'
import { previewManifestUrl, previewRealmUrl, publishPreview } from './preview-store'

it('rehashes changed assets and outputs, restores evictions and prunes only the current realm, a version late, after publishing', async () => {
  const realmUrl = previewRealmUrl('https://example.org/', 'island')
  const manifest = previewManifestUrl(realmUrl)
  const entries = new Map<string, Response>()
  const events: string[] = []
  const cache = {
    match: vi.fn(async (url: string) => entries.get(url)?.clone()),
    put: async (url: string, response: Response) => { events.push(url); entries.set(url, response) },
    keys: async () => [...entries.keys()].map(url => ({ url })),
    delete: async (url: string) => { events.push('delete'); entries.delete(url) }
  }
  vi.stubGlobal('caches', { open: async () => cache })
  onTestFinished(() => { vi.unstubAllGlobals() })
  const other = previewRealmUrl('https://example.org/', 'other') + 'content/contents/keep'
  entries.set(other, new Response())
  const sceneJson = { scene: { base: '0,0', parcels: ['0,0'] } }
  const model = new Uint8Array([1, 2])
  const code = new Uint8Array([3])
  const files = new Map([['sail.glb', model]])
  const buildOutputs = new Map([['bin/index.js', code]])
  const versions = new WeakMap<Uint8Array, string>()
  const publish = () => publishPreview({ realmUrl, projectId: 'island', sceneJson, files, buildOutputs, versions })
  const digest = vi.spyOn(crypto.subtle, 'digest')
  onTestFinished(() => digest.mockRestore())
  await publish()
  const [asset] = events
  expect(digest).toHaveBeenCalledTimes(2)
  expect(versions.has(code)).toBe(false)
  events.length = 0
  code[0]++
  await publish()
  expect(digest).toHaveBeenCalledTimes(3)
  expect(events).toEqual([expect.stringContaining('content/contents/'), manifest])
  expect(entries.has(asset)).toBe(true)
  entries.delete(asset)
  await publish()
  expect(entries.has(asset)).toBe(true)
  files.set('sail.glb', new Uint8Array([4, 5]))
  await publish()
  // a scene started on the version before still finds the old model
  expect(entries.has(asset)).toBe(true)
  await publish()
  expect(entries.has(asset)).toBe(false)
  expect(entries.has(other)).toBe(true)
  expect(cache.match.mock.calls.every(([url]) => url === manifest)).toBe(true)
  expect(await entries.get(manifest)?.json()).toMatchObject({ version: 5 })
})
