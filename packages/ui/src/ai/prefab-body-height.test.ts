import { describe, expect, it, vi } from 'vitest'
import { encodeGlb } from '../three/encode-glb'
import type { PrefabComposite } from '../prefabs/format'
import { prefabBodyHeightWarning } from './prefab-body-height'

const folder = 'custom/actor'
const file = encodeGlb({
  asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], accessors: [{ count: 3, min: [0, 0, 0], max: [1, 1.78, 1] }]
}, new Uint8Array())
function actor(bodyScale: number, boxScale = 2.4, tilt = false): PrefabComposite {
  return { version: 1, components: [
    { name: 'core::Transform', data: {
      '0': { json: {} }, '512': { json: { parent: 0, scale: { x: 1, y: 2, z: 1 } } },
      '513': { json: { parent: 512, scale: { x: 1, y: boxScale, z: 1 } } },
      '514': { json: { parent: 512, scale: { x: 1, y: bodyScale, z: 1 }, ...(tilt ? { rotation: { x: 1, y: 0, z: 0, w: 0 } } : {}) } }
    } },
    { name: 'core::GltfContainer', data: { '514': { json: { src: '{assetPath}/body.glb' } } } },
    { name: 'core::MeshCollider', data: { '513': { json: { mesh: { box: {} } } } } }
  ] }
}

describe('assistant prefab dimensions', () => {
  it('measures the saved file and both collider and model transforms', async () => {
    const read = vi.fn(async () => file)
    const warning = await prefabBodyHeightWarning(folder, actor(0.0135), read)
    expect(warning).toContain('0.0481 m')
    expect(warning).toContain('4.8 m')
    expect(warning).toContain('100×')
    expect(read.mock.calls).toEqual([['custom/actor/body.glb']])
  })

  it('accepts a human-sized body and a proportionately small creature', async () => {
    for (const [body, box] of [[1, 1.9], [0.02, 0.03]]) {
      expect(await prefabBodyHeightWarning(folder, actor(body, box), async () => file)).toBeUndefined()
    }
  })

  it('skips ambiguous and tilted shapes before opening a model file', async () => {
    const twoBodies = actor(.01)
    twoBodies.components[1].data['516'] = { json: { src: '{assetPath}/second.glb' } }
    const read = vi.fn(async () => file)
    for (const prefab of [twoBodies, actor(.01, 2.4, true)]) {
      expect(await prefabBodyHeightWarning(folder, prefab, read)).toBeUndefined()
    }
    expect(read).not.toHaveBeenCalled()
  })
})
