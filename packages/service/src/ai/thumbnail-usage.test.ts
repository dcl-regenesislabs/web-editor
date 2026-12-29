import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import type { ImageProvider } from './images.ts'
import { createWalletImages } from './thumbnail.ts'
import { createUsageMeter } from './usage.ts'

let dir = ''
beforeEach(async () => { dir = await mkdtemp(join(tmpdir(), 'usage-')) })
afterEach(() => rm(dir, { recursive: true, force: true }))

it('refuses several pictures the day has no room for, and still allows the one it has', async () => {
  const usage = createUsageMeter(dir, { daily: 4, weekly: 1000 }).forWallet(`0x${'a'.repeat(40)}`)
  const provider: ImageProvider = { generate: async () => ({ mimeType: 'image/png', data: 'P' }) }
  const images = createWalletImages(provider, usage, 4, undefined, 'drawings')
  expect(await images.refusal(3)).toBeNull()
  for (let i = 0; i < 3; i++) await images.generate({ prompt: 'p', references: [], format: 'png' })
  expect(await images.refusal(3)).toContain('needs 3 drawings, and fewer than that are left of today\'s 4')
  expect(await images.refusal()).toBeNull()
  await images.generate({ prompt: 'p', references: [], format: 'png' })
  expect(await images.refusal(3)).toContain('has made today\'s 4 drawings')
  expect(await images.refusal()).toContain('has made today\'s 4 drawings')
})
