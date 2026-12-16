import * as T from 'three'
import { expect, it } from 'vitest'
import { geometryAudit, supplyMissingUVs } from './geometry-audit'

it('uses physical texel proportions, indexed UVs and world transforms', () => {
  const texture = new T.DataTexture(new Uint8Array(32 * 4), 32, 1)
  const root = new T.Group()
  const pane: T.Mesh = new T.Mesh(new T.PlaneGeometry(32, 1), new T.MeshStandardMaterial({ map: texture }))
  root.add(pane)
  expect(geometryAudit(root, [])).toEqual([])
  root.scale.set(1, 32, 1)
  expect(geometryAudit(root, [])[0]).toContain('stretched')
  texture.repeat.y = 32
  expect(geometryAudit(root, [])).toEqual([])
  pane.geometry = pane.geometry.toNonIndexed()
  pane.geometry.getAttribute('uv').array.fill(0)
  expect(geometryAudit(root, [])[0]).toContain('collapsed')
  pane.geometry.userData.keepUVs = true
  expect(geometryAudit(root, [])).toEqual([])
  pane.geometry.deleteAttribute('uv')
  expect(geometryAudit(root, [])[0]).toContain('Missing')
})

it('recognizes a fixed quaternion despite opposite signs and accepts a moving track in a loop', () => {
  const root = new T.Group()
  const fixed = new T.QuaternionKeyframeTrack('Main.quaternion', [0, 1], [0, 0, 0, 1, 0, 0, 0, -1])
  const moving = new T.VectorKeyframeTrack('Head.position', [0, 0.5, 1], [0, 0, 0, 0, 0.2, 0, 0, 0, 0])
  const clip = new T.AnimationClip('Pose', 1, [fixed])
  expect(geometryAudit(root, [clip])[0]).toContain('no changing')
  clip.tracks.push(moving)
  expect(geometryAudit(root, [clip])).toEqual([])
})

it('maps textured custom triangles before export without replacing authored UVs or losing skin attributes', () => {
  const mesh = new T.Mesh(
    new T.PlaneGeometry(4, 2).translate(7, -3, 0),
    new T.MeshStandardMaterial({ normalMap: new T.Texture() })
  )
  const original = mesh.geometry
  original.deleteAttribute('uv')
  original.setAttribute('skinIndex', new T.Uint16BufferAttribute(new Uint16Array(16), 4))
  expect(supplyMissingUVs(mesh)).toHaveLength(1)
  expect(mesh.geometry.getAttribute('skinIndex').count).toBe(6)
  const uv = mesh.geometry.getAttribute('uv')
  expect(Math.min(...uv.array)).toBeCloseTo(0)
  expect(Math.max(...uv.array)).toBeCloseTo(1)
  expect(geometryAudit(mesh, [])).toEqual([])
  expect(supplyMissingUVs(mesh)).toEqual([])
  expect(mesh.geometry.getAttribute('uv')).toBe(uv)
  expect(original.getAttribute('uv')).toBeUndefined()
})

it('spots low glowing fixtures across a central approach before material merging', () => {
  const room = new T.Group()
  const floor = new T.Mesh(new T.BoxGeometry(12, 0.1, 8), new T.MeshStandardMaterial())
  floor.position.set(3, 0, 2)
  room.add(floor)
  const row = new T.Group()
  room.add(row)
  row.position.set(3, 2.7, -1.8)
  const bulb = new T.MeshStandardMaterial({ emissive: 0xffbb44 })
  for (const x of [-4, 0, 4]) {
    const lamp = new T.Mesh(new T.SphereGeometry(0.28), bulb)
    lamp.position.x = x
    row.add(lamp)
  }
  const check = () => geometryAudit(room, []).some(h => h.includes('center aisle'))
  expect(check()).toBe(true)
  room.rotation.y = Math.PI / 2
  expect(check()).toBe(true)
  row.position.y += 1
  expect(check()).toBe(false)
  row.position.y -= 1
  row.children[1].visible = false
  expect(check()).toBe(false)
  row.children[1].visible = true
  bulb.emissiveIntensity = 0
  expect(check()).toBe(false)
  bulb.emissiveIntensity = 1
  room.remove(floor)
  expect(check()).toBe(false)
})

it('compares the central supporting plane with the live item, ignoring a narrow tool', () => {
  const top = new T.Mesh(new T.BoxGeometry(1, 0.1, 1), new T.MeshStandardMaterial())
  const tool = new T.Mesh(new T.BoxGeometry(0.01, 0.2, 0.09), top.material)
  const root = new T.Group()
  root.add(top, tool)
  tool.position.y = 1.05
  top.position.y = 0.85
  expect(geometryAudit(root, [])).toEqual([])
  expect(geometryAudit(root, [], 1.05)[0]).toContain('0.900 m')
  top.position.y = 0.96
  expect(geometryAudit(root, [], 1.05)).toEqual([])
  top.position.y = 1.08
  expect(geometryAudit(root, [], 1.05)[0]).toContain('1.130 m')
  top.visible = false
  expect(geometryAudit(root, [], 1.05)).toEqual([])
})
