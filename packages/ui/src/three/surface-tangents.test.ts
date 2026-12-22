import { expect, it } from 'vitest'
import * as T from 'three'
import { supplySurfaceTangents } from './surface-tangents'

const mapped = () => new T.MeshStandardMaterial({ normalMap: new T.Texture() })

it('bakes signed unit tangents only for high-detail normal maps, including degenerate UVs', () => {
  const a = new T.Mesh(new T.PlaneGeometry(), mapped())
  const b = new T.Mesh(new T.BoxGeometry().toNonIndexed(), [mapped(), new T.MeshStandardMaterial()])
  b.geometry.attributes.uv.array.fill(0)
  const root = new T.Group().add(a, b)
  supplySurfaceTangents(root)
  expect(a.geometry.hasAttribute('tangent')).toBe(false)
  supplySurfaceTangents(root, 'high')
  for (const mesh of [a, b]) {
    const tangent = mesh.geometry.getAttribute('tangent')
    expect(tangent.count).toBe(mesh.geometry.attributes.position.count)
    for (let i = 0; i < tangent.count; i++) {
      expect(new T.Vector3().fromBufferAttribute(tangent, i).length()).toBeCloseTo(1)
      expect(Math.abs(tangent.getW(i))).toBe(1)
    }
  }
})

it('leaves shared geometry without baked tangents when normal maps use different UV sets in either order', () => {
  for (const reverse of [false, true]) {
    const shared = new T.PlaneGeometry()
    shared.setAttribute('uv1', new T.Float32BufferAttribute([1, 1, 1, 0, 0, 1, 0, 0], 2))
    const primary = new T.Mesh(shared, mapped())
    const alternate = new T.Mesh(shared, mapped())
    alternate.material.normalMap!.channel = 1
    const root = new T.Group()
    if (reverse) root.add(alternate, primary)
    else root.add(primary, alternate)
    supplySurfaceTangents(root, 'high')
    expect(shared.hasAttribute('tangent')).toBe(false)
  }
})

it('preserves authored tangents and skips plain, incomplete, deforming or alternate-UV surfaces', () => {
  const authored = new T.Mesh(new T.PlaneGeometry(), mapped())
  const tangent = new T.BufferAttribute(new Float32Array(16), 4)
  authored.geometry.setAttribute('tangent', tangent)
  const plain = new T.Mesh(new T.PlaneGeometry(), new T.MeshStandardMaterial())
  const missing = new T.Mesh(new T.PlaneGeometry().deleteAttribute('uv'), mapped())
  const morph = new T.Mesh(new T.PlaneGeometry(), mapped())
  morph.geometry.morphAttributes.position = [morph.geometry.attributes.position.clone()]
  const alternate = new T.Mesh(new T.PlaneGeometry(), mapped())
  alternate.material.normalMap!.channel = 1
  const skipped = [plain, missing, morph, alternate]
  supplySurfaceTangents(new T.Group().add(authored, ...skipped), 'high')
  expect(authored.geometry.getAttribute('tangent')).toBe(tangent)
  expect(tangent.array.every(value => value === 0)).toBe(true)
  for (const mesh of skipped) expect(mesh.geometry.hasAttribute('tangent')).toBe(false)
})
