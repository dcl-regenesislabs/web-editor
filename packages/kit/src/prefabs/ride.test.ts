import { expect, it, vi } from 'vitest'
import { AvatarAttach, engine, type Entity } from '@dcl/sdk/ecs'
import { createMovementClock, mountGear, rideFrame } from '../../runtime-modules/ride'

const movement = vi.hoisted(() => vi.fn<() => { previousStepTime: number } | null>())
const gear = vi.hoisted(() => ({
  parent: 8, position: { x: 2, y: 1, z: 5 }, rotation: { x: 0, y: 1, z: 0, w: 0 }, scale: { x: 2, y: 2, z: 2 }
}))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { PlayerEntity: 1, addEntity: () => 7, removeEntity: vi.fn() },
  AvatarAnchorPointType: { AAPT_POSITION: 0 },
  AvatarAttach: { create: vi.fn() },
  AvatarMovementInfo: { getOrNull: movement },
  Transform: { create: vi.fn(), get: () => gear, getMutable: () => gear, getMutableOrNull: () => gear }
}))

it('replays the same inputs and contact across frame rates and missed scene updates', () => {
  function replay(times: number[]) {
    const clock = createMovementClock()
    let height = 0
    let speed = 4
    let landed = 0
    let steps = 0
    for (const previousStepTime of times) {
      movement.mockReturnValue({ previousStepTime: Math.fround(previousStepTime) })
      clock.advance(1 / 60, dt => {
        steps++
        if (landed) return
        speed -= 9.81 * dt
        height += speed * dt
        if (height <= 0) landed = steps
      })
    }
    return { steps, landed, height }
  }
  const baseline = replay(Array(60).fill(1 / 60))
  expect(baseline.steps).toBe(120)
  expect(baseline.landed).toBeGreaterThan(0)
  for (const hz of [30, 120, 144]) expect(replay(Array(hz).fill(1 / hz))).toEqual(baseline)
  expect(replay([0.1, 0, 0.2, 0.05, 0.15, 0.25, 0.25])).toEqual(baseline)
})

it('samples travel between steps without feeding the fractional position back into physics', () => {
  const clock = createMovementClock()
  let applied = 0
  let position = 0
  for (const seconds of [0.016, 0.033, 0.021, 0.006, 0.104, 0.001]) {
    movement.mockReturnValue({ previousStepTime: seconds })
    applied += seconds
    const frame = clock.advance(0.016, dt => { position += 12 * dt })
    expect(position + 12 * frame.remainder).toBeCloseTo(12 * applied, 6)
  }
})

it('keeps partial time, respects a stopped player clock and discards history on a restart or long pause', () => {
  const clock = createMovementClock()
  const step = vi.fn()
  movement.mockReturnValue(null)
  expect(clock.advance(1 / 240, step).remainder).toBeCloseTo(1 / 240, 6)
  movement.mockReturnValue({ previousStepTime: 0 })
  expect(clock.advance(0.1, step).remainder).toBeCloseTo(1 / 240, 6)
  movement.mockReturnValue({ previousStepTime: 1 / 240 })
  clock.advance(0, step)
  expect(step).toHaveBeenCalledTimes(1)
  clock.advance(0, step)
  clock.reset()
  expect(clock.advance(0, step).remainder).toBeCloseTo(1 / 240, 6)
  for (const previousStepTime of [2, -0.01, NaN]) {
    movement.mockReturnValue({ previousStepTime })
    expect(clock.advance(0, step)).toMatchObject({ discontinuity: true, remainder: 0 })
  }
  expect(step).toHaveBeenCalledTimes(1)
})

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

it('attaches a remote rider’s gear to their avatar and releases only their anchor on dismount', () => {
  const original = structuredClone(gear)
  const release = mountGear(42 as Entity, { x: 0, y: 0, z: 0 }, 'other')
  expect(gear.parent).toBe(7)
  expect(AvatarAttach.create).toHaveBeenCalledWith(gear.parent, { avatarId: 'other', anchorPointId: 0 })
  release()
  expect(engine.removeEntity).toHaveBeenCalledWith(7)
  expect(gear).toEqual(original)
})
