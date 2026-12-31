import { beforeEach, expect, it, vi } from 'vitest'
import { TOOL_MOVES } from '../../../contract/src/held-moves'
import { createHeldTool } from '../../runtime-modules/heldTool'
import { createBladeSwing } from '../../runtime-modules/pure/bladeSwing'

const mocks = vi.hoisted(() => ({ play: vi.fn(), stop: vi.fn(), release: vi.fn(), grip: vi.fn(), carry: vi.fn() }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { PlayerEntity: 1 },
  Transform: { getOrNull: () => ({ position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }) }
}))
vi.mock('../../runtime-modules/avatarAction', () => ({ playAction: mocks.play, stopAction: mocks.stop }))
vi.mock('../../runtime-modules/hand', () => ({ gripTool: mocks.grip, carryTool: mocks.carry }))

const clip = (name: 'slash' | 'chop' | 'throw') => {
  const { right: { at, axis }, stroke } = TOOL_MOVES[name]
  return { name, src: name + '.glb', stroke, at, axis, release: name === 'throw' }
}
const design = { radius: .02, guard: 'guard.glb', swings: [clip('slash'), clip('chop')] }
const still = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }
const front = { x: .26, y: 1.2, z: .9 }

beforeEach(() => {
  vi.clearAllMocks()
  mocks.grip.mockReturnValue(mocks.release)
  mocks.carry.mockReturnValue(mocks.release)
})

it.each([1 / 60, .25])('cuts a target ahead once per swing at %s s per tick, and never one behind or out of reach', dt => {
  const blade = createBladeSwing(design, .9)
  const hits: unknown[] = []
  blade.begin(1, still)
  for (let t = 0; t < .7; t += dt) {
    blade.advance(dt, still)
    hits.push(blade.hit('front', front, front, .15))
    expect(blade.hit('behind', { x: .26, y: 1.2, z: -1 }, { x: .26, y: 1.2, z: -1 }, .15)).toBeUndefined()
    expect(blade.hit('far', { x: .26, y: 1.2, z: 2.5 }, { x: .26, y: 1.2, z: 2.5 }, .15)).toBeUndefined()
  }
  expect(hits.filter(Boolean)).toHaveLength(1)
  blade.begin(1, still)
  blade.advance(.3, still)
  expect(blade.hit('front', front, front, .15)).toBeDefined()
})

it('turns the cut with the player', () => {
  const blade = createBladeSwing(design, .9)
  const back = { ...still, rotation: { x: 0, y: 1, z: 0, w: 0 } }
  blade.begin(1, back)
  blade.advance(.3, back)
  expect(blade.hit('front', front, front, .15)).toBeUndefined()
  const behind = { x: -front.x, y: front.y, z: -front.z }
  expect(blade.hit('behind', behind, behind, .15)).toBeDefined()
})

it('runs the combo between guards, refusing a second swing until the first ends', () => {
  const sword = createHeldTool(7 as never, design, .9)
  expect(sword.swing()).toBe(true)
  expect(sword.swing()).toBe(false)
  for (let i = 0; i < 45; i++) sword.update(1 / 60)
  expect(sword.swinging).toBe(false)
  expect(sword.swing()).toBe(true)
  expect(mocks.play.mock.calls.map(call => call[1])).toEqual(['guard.glb', 'slash.glb', 'guard.glb', 'chop.glb'])
  sword.stop()
  expect(mocks.stop).toHaveBeenCalledOnce()
  expect(mocks.release).toHaveBeenCalledOnce()
  expect(mocks.grip).toHaveBeenCalledOnce()
})

it.each([1 / 60, .1])('lets go of a thrown object once, ahead at shoulder height, without returning to the ready pose at %s s per tick', dt => {
  const ball = createHeldTool(7 as never, { ...design, swings: [clip('throw')] })
  ball.swing()
  const thrown = []
  for (let t = 0; t < 1; t += dt) {
    const from = ball.update(dt)
    if (from) thrown.push(from)
    expect(mocks.release).toHaveBeenCalledTimes(thrown.length)
  }
  expect(thrown).toHaveLength(1)
  expect(thrown[0].z).toBeGreaterThan(.35)
  expect(thrown[0].y).toBeGreaterThan(1.3)
  expect(mocks.play.mock.calls.map(call => call[1])).toEqual(['guard.glb', 'throw.glb'])
  expect(mocks.stop).toHaveBeenCalledOnce()
  expect(ball.swing()).toBe(false)
})

it('never stops the pose of the next object when a thrown one finishes its clip', () => {
  const throwing = { ...design, swings: [clip('throw')] }
  const first = createHeldTool(7 as never, throwing)
  first.swing()
  while (!first.update(1 / 60)) { /* until it leaves the hand */ }
  createHeldTool(8 as never, throwing)
  for (let i = 0; i < 60; i++) first.update(1 / 60)
  const [next] = mocks.play.mock.calls.at(-1)!
  expect(mocks.stop.mock.calls.flat()).not.toContain(next)
})

it('carries a wide object between the palms and has no move to play', () => {
  const box = createHeldTool(7 as never, { radius: .02, width: .4, guard: 'carry.glb', swings: [] })
  expect(mocks.carry).toHaveBeenCalledWith(7, .4)
  expect(mocks.grip).not.toHaveBeenCalled()
  expect(() => box.swing()).toThrow(/no moves/)
  box.stop()
  expect(mocks.release).toHaveBeenCalledOnce()
})
