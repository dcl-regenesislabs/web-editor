import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { displayPlacement } from '@dcl-editor/contract'
import { checkStrokeGrips, fitModelHeight, fitNewDisplay } from './model-placement'

it('rejects a tool exported behind its grip without prescribing a forward stance', () => {
  const model = {
    min: { x: -.56, y: .05, z: -1.1 }, max: { x: .5, y: 1.24, z: -.28 }, size: { x: 1.06, y: 1.19, z: .82 }
  }
  expect(() => checkStrokeGrips(model, [[.26, 1.19, .31]])).toThrow(/\+Z forward/)
  expect(() => checkStrokeGrips(model, [[.26, 1.19, -.31]])).not.toThrow()
  expect(() => checkStrokeGrips(model, undefined)).not.toThrow()
})

const bounds = {
  min: { x: -15.1598985, y: 33.6317639, z: -15.9243192 },
  max: { x: -8.3458934, y: 40.0511446, z: -8.3926146 },
  size: { x: 6.8140051, y: 6.4193807, z: 7.5317046 }
}

describe('fitting catalog models to a requested height', () => {
  it.each([0, Math.PI / 2, Math.PI / 4])('centres and grounds an offset model after rotation (%s radians)', (angle) => {
    const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 1, 0).normalize(), angle)
    const pose = fitModelHeight(bounds, 5, { x: 16, y: 2, z: 16 }, { x: rotation.x, y: rotation.y, z: rotation.z, w: rotation.w })
    const box = new THREE.Box3(new THREE.Vector3(bounds.min.x, bounds.min.y, bounds.min.z), new THREE.Vector3(bounds.max.x, bounds.max.y, bounds.max.z))
    box.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(pose.position.x, pose.position.y, pose.position.z),
      new THREE.Quaternion(pose.rotation.x, pose.rotation.y, pose.rotation.z, pose.rotation.w),
      new THREE.Vector3(pose.scale.x, pose.scale.y, pose.scale.z)))
    expect(box.min.y).toBeCloseTo(2)
    expect(box.max.y).toBeCloseTo(7)
    expect(box.getCenter(new THREE.Vector3()).x).toBeCloseTo(16)
    expect(box.getCenter(new THREE.Vector3()).z).toBeCloseTo(16)
    expect(pose.scale.x).toBe(pose.scale.y)
    expect(pose.scale.y).toBe(pose.scale.z)
  })

  it.each([0, -1, NaN, Infinity, '5'])('rejects an invalid height (%s)', (height) => {
    expect(() => fitModelHeight(bounds, height)).toThrow('height')
  })

  it('refuses unknown or flat bounds and malformed transforms', () => {
    expect(() => fitModelHeight(null, 5)).toThrow('reliable bounds')
    expect(() => fitModelHeight({ min: bounds.min, max: bounds.min, size: { x: 0, y: 0, z: 0 } }, 5)).toThrow('no height')
    expect(() => fitModelHeight(bounds, 5, { y: NaN })).toThrow('finite')
    expect(() => fitModelHeight(bounds, 5, undefined, { x: 0, y: 0, z: 0, w: 0 })).toThrow('nonzero')
  })
})

it('leaves displays with attachments or an existing renderer at their original scale', () => {
  const config = { scene: { base: '0,0', parcels: ['0,0'] },
    spawnPoints: [{ position: { x: 8, y: 0, z: 4 }, cameraTarget: { x: 8, y: 0, z: 8 } }] }
  const prop = { min: { x: -0.1, y: 0, z: -0.1 }, max: { x: 0.1, y: 0.3, z: 0.1 }, size: { x: 0.2, y: 0.3, z: 0.2 } }
  const slot = { Transform: displayPlacement(config) }
  const fit = (parent: Record<string, unknown>, child = {}) => fitNewDisplay(config, { '512': parent, '513': child }, '512', prop, true)
  expect(fit(slot)?.scale?.x).toBeGreaterThan(1)
  expect(fit(slot, { Transform: { parent: 512 } })).toBeUndefined()
  expect(fit({ ...slot, GltfContainer: { src: 'prop.glb' } })).toBeUndefined()
  expect(fit({ ...slot, MeshRenderer: { box: {} } })).toBeUndefined()
})
