import { expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import { mountGear, rideFrame } from '../../runtime-modules/ride'

const gear = vi.hoisted(() => ({
  parent: 8, position: { x: 2, y: 1, z: 5 }, rotation: { x: 0, y: 1, z: 0, w: 0 }, scale: { x: 2, y: 2, z: 2 }
}))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { PlayerEntity: 1 },
  Transform: { get: () => gear, getMutable: () => gear, getMutableOrNull: () => gear }
}))

it.each([[0, 0], [45, 315], [-45, 45], [450, 270], [-450, 90]])('faces the same way as the gear at %i degrees', (heading, orientation) => {
  expect(rideFrame(heading, 12, -8)).toEqual({ orientation, tiltPitch: -12, tiltRoll: 8 })
})

it('uses one player-relative transform through turns and restores the original on exit', () => {
  const original = structuredClone(gear)
  const offset = { x: 0, y: -0.04, z: 0 }
  const release = mountGear(42 as Entity, offset)
  expect(gear).toEqual({ parent: 1, position: offset, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: original.scale })
  release()
  expect(gear).toEqual(original)
})
