import * as T from 'three'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { craft } from './craft'
import { geometryAudit } from './geometry-audit'

type Volumes = Parameters<ReturnType<typeof craft>['plush']>[2]
const body: Volumes = [
  [0, 0.9, 0, 0.4, 0.35, 0.36],
  [0, 0.4, 0, 0.3, 0.32, 0.28]
]

beforeEach(() => {
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      constructor(public width: number, public height: number) {}
      getContext() {
        return this
      }
      createImageData(w: number, h: number) {
        return { data: new Uint8ClampedArray(w * h * 4) }
      }
      putImageData() {}
    }
  )
})
afterEach(() => vi.unstubAllGlobals())

const make = (options: Parameters<ReturnType<typeof craft>['plush']>[3]) => {
  const root = new T.Group()
  return { root, skin: craft(root, []).plush(root, '#a79cec', body, options) }
}
const fur = (skin: T.Mesh) => skin.children.find((n): n is T.Mesh => n instanceof T.Mesh)!.geometry as T.BufferGeometry

it.each([1_500, 6_000, 16_000])('spends about %i triangles on a whole furry body with a face', (triangles) => {
  let spent = 0
  make({ triangles, face: {} }).skin.traverse((node) => {
    if (node instanceof T.Mesh) spent += (node.geometry.index ?? node.geometry.getAttribute('position')).count / 3
  })
  expect(spent).toBeGreaterThan(triangles * 0.6)
  expect(spent).toBeLessThan(triangles * 1.25)
})

it('grows the same fur every build, outside the skin', () => {
  const a = fur(make({ nap: 0.08 }).skin),
    b = fur(make({ nap: 0.08 }).skin)
  expect(a.getAttribute('position').array).toEqual(b.getAttribute('position').array)
  a.computeBoundingBox()
  expect(a.boundingBox!.max.x).toBeGreaterThan(0.4)
  expect(make({ nap: 0 }).skin.children).toHaveLength(0)
})

it('blends smooth skin markings within faces without adding triangles or vertex colors', () => {
  const plain = make({ nap: 0 }).skin.geometry
  const marked = make({ nap: 0, areas: [{ at: [0, .9, -.36], size: [.14, .1, .15], shade: '#ff8977' }] }).skin.geometry
  const uv = marked.getAttribute('uv')
  expect(uv.count).toBe(plain.index!.count)
  expect(marked.hasAttribute('color')).toBe(false)
  const tones = new Set(Array.from({ length: uv.count }, (_, i) => uv.getX(i)))
  expect(tones.size).toBeGreaterThan(3)
})

it('seats features on the blended muzzle in local space even on a posed head', () => {
  const root = new T.Group()
  const kit = craft(root, [])
  const head = kit.plush(root, '#a79cec', [body[0], [0, .9, -.3, .22, .14, .19]], { nap: 0 })
  head.position.set(1, 2, 3)
  head.rotation.y = Math.PI / 2
  root.updateMatrixWorld(true)
  const nose = kit.onSkin(head, [0, .9, 0])
  expect(nose.parent).toBe(head)
  expect(nose.position.z).toBeCloseTo(-.49, 2)
  expect(nose.getWorldPosition(new T.Vector3()).x).toBeCloseTo(.51, 2)
  expect(new T.Vector3(0, 0, -1).applyQuaternion(nose.quaternion).z).toBeLessThan(-.99)
  expect(() => kit.onSkin(head, [0, 2, 0])).toThrow(/missed/)
})

it('sets the eyes on the front of the head and keeps fur off them', () => {
  const { root, skin } = make({ nap: 0.08, face: {} })
  root.updateMatrixWorld(true)
  expect(skin.eyes).toHaveLength(2)
  const roots = fur(skin).getAttribute('position')
  const p = new T.Vector3()
  for (const eye of skin.eyes) {
    const at = eye.getWorldPosition(new T.Vector3())
    expect(at.z).toBeLessThan(-0.25)
    // The first vertex of each tuft is its root.
    for (let i = 0; i < roots.count; i += 9) if (p.fromBufferAttribute(roots, i).distanceTo(at) < 0.05) throw Error('Fur over an eye')
  }
})

it('does not report painted gradients as stretched textures', () => {
  const { root } = make({ nap: 0.08, areas: [{ at: [0, 0.4, -0.2], size: [0.2, 0.2, 0.2], shade: '#fff0d8' }], face: {} })
  expect(geometryAudit(root, [])).toEqual([])
})

it('refuses more shades than one sheet holds', () => {
  const root = new T.Group()
  const kit = craft(root, [])
  const ball = new T.SphereGeometry(1, 8, 6)
  for (let i = 0; i < 16; i++) kit.smooth(root, i * 4096, ball)
  expect(() => kit.smooth(root, '#ffffff', ball)).toThrow(/16 soft shades/)
})
