import { expect, it, vi } from 'vitest'
import { encodeSceneDesign, SCENE_DESIGN_PATH } from '@dcl-editor/contract'
import { dataLayerReadFileBytes } from '../engine/datalayer'
import { modelSource } from './model-source'

vi.mock('../engine/datalayer', () => ({ dataLayerReadFileBytes: vi.fn() }))

it('reads full-width digits in draft numbers without changing lettering or saved scripts', async () => {
  const code = "const dial１ = .１５1; paint(dial１, '第１２号')"
  expect((await modelSource({ code })).code).toBe("const dial１ = .151; paint(dial１, '第１２号')")
  vi.mocked(dataLayerReadFileBytes).mockResolvedValueOnce(new TextEncoder().encode(code))
  expect((await modelSource({ script: 'models/src/dial.js' })).code).toBe(code)
})

it('rebuilds the same saved geometry script with the current gameplay dimensions', async () => {
  const read = vi.mocked(dataLayerReadFileBytes)
  read.mockClear()
  const code = 'const r = addons.sceneDesign.settings.ringRadius'
  const script = 'models/src/rings.js'
  const encode = (s: string) => new TextEncoder().encode(s)
  await modelSource({ code: 'const r = 1' })
  expect(read).not.toHaveBeenCalled()
  for (const ringRadius of [2, 2.5]) {
    const data = { settings: { ringRadius, markers: [{ name: 'Arch', at: [8, 1, 3] }] } }
    read.mockResolvedValueOnce(encode(code)).mockResolvedValueOnce(encode(encodeSceneDesign(data)))
    expect(await modelSource({ script })).toEqual({ code, script, sceneDesign: data })
    expect(read).toHaveBeenLastCalledWith(SCENE_DESIGN_PATH)
  }
})
