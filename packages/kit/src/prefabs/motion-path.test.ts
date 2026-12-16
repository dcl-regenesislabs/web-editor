import { beforeEach, expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { MotionPath } from '../../prefabs/motion-path/scripts/motion-path'

const fx = vi.hoisted(() => ({
  server: false,
  pose: { position: { x: 5, y: 2, z: 3 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => fx.server }))
vi.mock('@dcl/sdk/ecs', () => ({
  Transform: { get: () => fx.pose, getMutable: () => fx.pose }
}))
const id = 512 as Entity
beforeEach(() => {
  fx.server = false
  fx.pose = { position: Vector3.create(5, 2, 3), rotation: Quaternion.Identity() }
})

it('aims local -Z down the tangent and closes the loop without accumulating drift', () => {
  const path = new MotionPath('', id, 'orbit', 4, 4, 0, Math.PI)
  path.start()
  expect(fx.pose.position.z).toBeCloseTo(5)
  expect(Vector3.rotate(Vector3.create(0, 0, -1), fx.pose.rotation).x).toBeCloseTo(1)
  path.update(1)
  expect(fx.pose.position.x).toBeCloseTo(7)
  expect(fx.pose.position.z).toBeCloseTo(3)
  path.update(3)
  expect(fx.pose.position.x).toBeCloseTo(5)
  expect(fx.pose.position.z).toBeCloseTo(5)
})

it('moves at even speed on the curved path and preserves an authored heading', () => {
  fx.pose.rotation = Quaternion.fromEulerDegrees(0, 90, 0)
  const path = new MotionPath('', id, 'eight', 7, 4, 1, 2, 0, false)
  path.start()
  const rotation = fx.pose.rotation
  let high = 0
  for (let i = 0; i < 200; i++) {
    const before = fx.pose.position
    path.update(0.025)
    expect(Vector3.distance(before, fx.pose.position)).toBeCloseTo(0.05, 2)
    expect(fx.pose.rotation).toEqual(rotation)
    high = Math.max(high, fx.pose.position.y)
  }
  expect(high).toBeCloseTo(3, 1)
})

it('leaves authoritative and malformed routes stationary', () => {
  for (const [server, width] of [
    [true, 4],
    [false, -1],
    [false, NaN]
  ] as const) {
    fx.server = server
    const path = new MotionPath('', id, 'orbit', width)
    path.start()
    path.update(1)
    expect(fx.pose.position).toEqual({ x: 5, y: 2, z: 3 })
  }
})
