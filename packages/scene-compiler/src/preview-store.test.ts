import { expect, it, onTestFinished, vi } from 'vitest'
import { previewContentUrl, previewManifestUrl, previewRealmUrl, publishPreview, type PreviewManifest } from './preview-store'

function previewCache() {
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
  return { cache, entries, events }
}

it('keeps scene emotes playable on peers even with long preview and file names', async () => {
  const projectId = 'p'.repeat(64)
  const realmUrl = previewRealmUrl('https://example.org/', projectId)
  const sceneJson = { scene: { base: '0,0', parcels: ['0,0'] } }
  const path = 'animations/closepush-c869e258_emote.glb'
  const files = new Map([[path, new Uint8Array([1])], ['custom/arena/Brace_EMOTE.GLB', new Uint8Array([1])]])
  const { entries } = previewCache()
  async function publish() {
    await publishPreview({ realmUrl, projectId, machineId: 'w'.repeat(64), sceneJson, files, buildOutputs: new Map() })
    const manifest: PreviewManifest = await entries.get(previewManifestUrl(realmUrl))?.clone().json()
    const { id, content } = manifest.entity
    for (const { hash } of content) {
      const urn = `urn:decentraland:off-chain:scene-emote:${id}-${hash}-false`
      expect(new TextEncoder().encode(urn).length).toBeLessThanOrEqual(256)
      expect(entries.has(previewContentUrl(realmUrl, hash))).toBe(true)
    }
    return content.map(file => file.hash)
  }
  const [push, brace] = await publish()
  expect(push).not.toBe(brace)
  files.set(path, new Uint8Array([2]))
  const [newPush, sameBrace] = await publish()
  expect(newPush).not.toBe(push)
  expect(sameBrace).toBe(brace)
})

it('rehashes changed assets and outputs, restores evictions and prunes only the current realm, a version late, after publishing', async () => {
  const realmUrl = previewRealmUrl('https://example.org/', 'island')
  const manifest = previewManifestUrl(realmUrl)
  const { cache, entries, events } = previewCache()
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
