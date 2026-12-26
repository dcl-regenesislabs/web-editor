import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { createVoiceStore } from './voice-store.ts'

const wallet = '0x' + 'a'.repeat(40)
const key = 'b'.repeat(32)
const first = 'voice_' + '1'.repeat(32)
const second = 'voice_' + '2'.repeat(32)
let root: string

beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'assistant-voices-')) })
afterEach(async () => { await rm(root, { recursive: true, force: true }) })

it('retains a private reference across restarts only for the same wallet and project', async () => {
  await createVoiceStore(root).forProject(wallet, 'ward').save(key, first)
  const store = createVoiceStore(root)
  expect(await store.forProject(wallet.toUpperCase(), 'ward').read(key)).toBe(first)
  await expect(store.forProject(wallet, 'other').read(key)).rejects.toThrow('Saved voice unavailable.')
  await expect(store.forProject('0x' + 'c'.repeat(40), 'ward').read(key)).rejects.toThrow('Saved voice unavailable.')
  await store.forProject(wallet, 'other').save(key, second)
  expect(await store.forProject(wallet, 'other').read(key)).toBe(second)
  expect(await store.forProject(wallet, 'ward').read(key)).toBe(first)
})

it('allows exactly one writer for the same key without disclosing the reference', async () => {
  const mine = createVoiceStore(root).forProject(wallet, 'ward')
  const results = await Promise.allSettled([mine.save(key, first), mine.save(key, second)])
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1)
  const saved = await mine.read(key)
  expect(saved).toBe(results[0].status === 'fulfilled' ? first : second)
  await expect(mine.save(key, first)).rejects.toThrow(/^Could not store the voice reference\.$/)
  expect(await mine.read(key)).toBe(saved)
  const files = await readdir(root)
  expect(files).toHaveLength(1)
  for (const privateValue of [key, wallet, 'ward', saved]) expect(files[0]).not.toContain(privateValue)
  if (process.platform !== 'win32') expect((await stat(join(root, files[0]))).mode & 0o777).toBe(0o600)
})

it('rejects unsafe references, stock IDs and damaged records', async () => {
  const mine = createVoiceStore(root).forProject(wallet, 'ward')
  for (const invalid of ['../' + key, key.toUpperCase(), key.slice(1)]) {
    await expect(mine.save(invalid, first)).rejects.toThrow(/^Invalid voice reference\.$/)
    await expect(mine.read(invalid)).rejects.toThrow(/^Invalid voice reference\.$/)
  }
  const stock = 'voice_vc_' + 'f'.repeat(32)
  await expect(mine.save(key, stock)).rejects.toThrow(/^Invalid saved voice\.$/)
  expect(await readdir(root)).toEqual([])
  await mine.save(key, first)
  const [file] = await readdir(root)
  for (const damaged of [JSON.stringify(stock), JSON.stringify(first).slice(0, -1)]) {
    await writeFile(join(root, file), damaged)
    await expect(mine.read(key)).rejects.toThrow(/^Saved voice unavailable\.$/)
  }
})
