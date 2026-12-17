import { readFileSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { fitStarterGround } from './starter-ground'
import { dataLayerReadFile } from '../engine/datalayer'

vi.mock('../engine/datalayer', () => ({ dataLayerReadFile: vi.fn() }))

it('only fits an unchanged starter meadow before installing generated terrain', async () => {
  const source = readFileSync(new URL('../../../kit/templates/blank/models/src/terrain.js', import.meta.url), 'utf8')
  const request = { into: 'Terrain', starterGround: { width: 144, depth: 176 } }
  const target = { Transform: { parent: 0 }, GltfContainer: { src: 'models/terrain-f2bddd39.glb' } }
  const settings = vi.fn()
  const signal = new AbortController().signal
  vi.mocked(dataLayerReadFile).mockResolvedValueOnce(source + '// edited').mockResolvedValueOnce(source)
  await expect(fitStarterGround(request, { 512: { ...target, Transform: { position: { x: 3 } } } }, '512', signal, settings)).rejects.toThrow('preserve')
  await expect(fitStarterGround(request, { 512: { ...target, GltfContainer: { src: 'models/site.glb' } } }, '512', signal, settings)).rejects.toThrow('preserve')
  await expect(fitStarterGround(request, { 512: target }, '512', signal, settings)).rejects.toThrow('preserve')
  expect(settings).not.toHaveBeenCalled()
  const player = { Transform: {}, PlayerIdentityData: {} }
  await expect(fitStarterGround(request, { 512: target, 65571: player, 66049: { Transform: {} } }, '512', signal, settings)).rejects.toThrow('preserve')
  await fitStarterGround(request, { 512: target, 65571: player }, '512', signal, settings)
  expect(settings).toHaveBeenCalledWith({ fitArea: request.starterGround })
})
