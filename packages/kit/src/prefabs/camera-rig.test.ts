import { expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import { CameraRig } from '../../prefabs/camera-rig/scripts/camera-rig'

const host = vi.hoisted(() => {
  type Store = Map<number, Record<string, unknown>>
  const store = (values: Store) => ({
    getOrNull: (entity: number) => values.get(entity) ?? null,
    create: (entity: number, value: Record<string, unknown> = {}) => void values.set(entity, value),
    createOrReplace: (entity: number, value: Record<string, unknown> = {}) => void values.set(entity, value)
  })
  let next = 600
  return { store, transforms: new Map() as Store, mainCamera: new Map() as Store, virtualCameras: new Map() as Store, addEntity: () => next++ }
})

vi.mock('@dcl/sdk/ecs', () => ({
  engine: { RootEntity: 0, PlayerEntity: 1, CameraEntity: 2, addEntity: host.addEntity },
  Transform: host.store(host.transforms),
  MainCamera: host.store(host.mainCamera),
  VirtualCamera: host.store(host.virtualCameras),
  TriggerArea: { getOrNull: () => null, setBox: () => {}, setSphere: () => {}, deleteFrom: () => {} },
  UiCanvasInformation: { getOrNull: () => null },
  triggerAreaEventsSystem: { onTriggerEnter: () => {}, onTriggerStay: () => {}, onTriggerExit: () => {} }
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => false }))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => false }))

const RIG = 512 as Entity
const LEVEL = { x: 0, y: 0, z: 0, w: 1 }

function stand(x: number, z: number): void {
  host.transforms.set(1, { position: { x, y: 0, z }, rotation: LEVEL, scale: { x: 1, y: 1, z: 1 } })
}

it('gives a player standing in its area the rig camera with no trigger event, and the default one back after they leave', () => {
  host.transforms.set(RIG, { position: { x: 16, y: 0, z: 16 }, rotation: LEVEL, scale: { x: 14, y: 4, z: 10 } })
  const rig = new CameraRig('', RIG)
  rig.start()
  const [camera] = [...host.virtualCameras.keys()]

  stand(16, 13)
  rig.update(1 / 30)
  expect(host.mainCamera.get(2)).toEqual({ virtualCameraEntity: camera })

  stand(16, 30)
  rig.update(0.2)
  expect(host.mainCamera.get(2)).toEqual({ virtualCameraEntity: camera })
  rig.update(0.2)
  expect(host.mainCamera.get(2)).toEqual({})
})

it('recovers an always-on camera after a reset without taking over a cutscene or rewriting stable frames', () => {
  host.transforms.set(RIG, { position: { x: 16, y: 0, z: 16 }, rotation: LEVEL, scale: { x: 14, y: 4, z: 10 } })
  const rig = new CameraRig('', RIG, 'isometric', 'always')
  rig.start()
  rig.update(0.1)
  const camera = [...host.virtualCameras.keys()].at(-1)
  expect(host.mainCamera.get(2)).toEqual({ virtualCameraEntity: camera })
  host.mainCamera.delete(2)
  rig.update(0.1)
  const restored = host.mainCamera.get(2)
  expect(restored).toEqual({ virtualCameraEntity: camera })
  rig.update(0.1)
  expect(host.mainCamera.get(2)).toBe(restored)
  host.mainCamera.set(2, { virtualCameraEntity: 999 })
  rig.update(0.1)
  expect(host.mainCamera.get(2)).toEqual({ virtualCameraEntity: 999 })
  host.mainCamera.set(2, {})
  rig.update(0.1)
  expect(host.mainCamera.get(2)).toEqual(restored)
})
