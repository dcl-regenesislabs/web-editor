import { beforeEach, expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import { mountHand } from '../../runtime-modules/hand'

const sdk = vi.hoisted(() => ({
  next: 40, remove: vi.fn(), attach: vi.fn(), server: false,
  prop: { parent: 3, position: { x: 10, y: 2, z: 8 }, rotation: { x: 0, y: 1, z: 0, w: 0 }, scale: { x: 2, y: 2, z: 2 } }
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => sdk.server }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { addEntity: () => ++sdk.next, removeEntity: sdk.remove },
  AvatarAnchorPointType: { AAPT_LEFT_HAND: 2, AAPT_RIGHT_HAND: 3 },
  AvatarAttach: { create: sdk.attach },
  Transform: { create: vi.fn(), getMutable: () => sdk.prop, getMutableOrNull: () => sdk.prop }
}))

const item = 20 as Entity
const original = structuredClone(sdk.prop)
beforeEach(() => {
  vi.clearAllMocks()
  sdk.prop = structuredClone(original)
  sdk.server = false
})

it('moves the grip with the animated hand and restores the scene placement exactly once', () => {
  const position = { x: 0.04, y: 0.09, z: 0 }
  const release = mountHand(item, { position })
  expect(sdk.attach).toHaveBeenCalledWith(sdk.next, { avatarId: undefined, anchorPointId: 3 })
  expect(sdk.prop).toEqual({ ...original, parent: sdk.next, position, rotation: { x: 0, y: 0, z: 0, w: 1 } })
  release()
  release()
  expect(sdk.prop).toEqual(original)
  expect(sdk.remove.mock.calls).toEqual([[sdk.next]])
})

it('transfers a prop without letting an old release undo the new grip', () => {
  const first = mountHand(item)
  const prior = sdk.next
  const rotation = { x: 1, y: 0, z: 0, w: 0 }
  const second = mountHand(item, { hand: 'left', avatarId: 'other', rotation })
  first()
  expect(sdk.remove.mock.calls).toEqual([[prior]])
  expect(sdk.attach).toHaveBeenLastCalledWith(sdk.next, { avatarId: 'other', anchorPointId: 2 })
  expect(sdk.prop).toMatchObject({ parent: sdk.next, rotation })
  second()
  expect(sdk.prop).toEqual(original)
})

it('does not reclaim a launched projectile', () => {
  const release = mountHand(item)
  sdk.prop.parent = 0
  sdk.prop.position = { x: 4, y: 2, z: 8 }
  release()
  expect(sdk.prop).toMatchObject({ parent: 0, position: { x: 4, y: 2, z: 8 } })
  expect(sdk.remove).toHaveBeenCalledOnce()
})

it('leaves the server out of visual attachment', () => {
  sdk.server = true
  expect(() => mountHand(item)).toThrow(/client/i)
  expect(sdk.attach).not.toHaveBeenCalled()
})
