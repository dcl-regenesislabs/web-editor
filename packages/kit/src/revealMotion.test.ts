import { expect, it, vi } from 'vitest'
import { setReveal, revealStart } from '../runtime-modules/pure/reveal'
import { revealMotion } from '../runtime-modules/revealMotion'

const pose = (name: string) => ({ name, position: { x: 1, y: 5, z: 2 },
  scale: { x: 2, y: 3, z: 4 }, rotation: { x: 0, y: 0, z: 0, w: 1 } })
const scene = vi.hoisted(() => new Map<number, ReturnType<typeof pose>>())
const mutable = vi.hoisted(() => vi.fn((id: number) => scene.get(id)))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: {
    getComponentOrNull: () => ({}),
    getEntitiesWith: () => Array.from(scene, ([id, item]) => [id, { value: item.name }])
  },
  PlayerIdentityData: { getOrNull: () => ({ address: 'Alice' }) },
  Transform: { has: (id: number) => scene.has(id), getOrNull: (id: number) => scene.get(id), getMutable: mutable }
}))

function server() {
  const state = {}
  return { state, time: 0, now() { return this.time }, setState: vi.fn((patch: object) => { Object.assign(state, patch) }) }
}

it('keeps personal unlocks separate and does not restart a reveal on repeated success', () => {
  const game = server()
  setReveal(game, 'Key', true, 'Alice')
  game.time = 200
  setReveal(game, 'Key', true, 'alice')
  expect(game.setState).toHaveBeenCalledTimes(1)
  expect(revealStart(game, 'Key', 'ALICE')).toBe(0)
  expect(revealStart(game, 'Key', 'bob')).toBeNull()
  setReveal(game, 'Key', true)
  expect(revealStart(game, 'Key', 'bob')).toBe(200)
  setReveal(game, 'Key', false)
  setReveal(game, 'Key', false, 'alice')
  expect(game.state).toEqual({ 'reveal:Key': {} })
})

it('restores authored poses on reset and catches up late models without dirtying settled transforms', () => {
  scene.clear()
  const game = server()
  const key = pose('Key')
  const gate = pose('Gate')
  scene.set(1, key)
  scene.set(2, gate)
  const tick = revealMotion(game, [{ target: 'Key', motion: 'rise' }, { target: 'Gate', motion: 'lift' },
    { target: 'Rotor', motion: 'spin' }])
  tick()
  expect(key.scale.x).toBe(0)
  setReveal(game, 'Gate', true, 'bob')
  setReveal(game, 'Key', true, 'alice')
  setReveal(game, 'Rotor', true)
  game.time = 600
  tick()
  expect(key.scale).toEqual({ x: 1, y: 1.5, z: 2 })
  expect(gate.position.y).toBe(5)
  setReveal(game, 'Gate', true, 'alice')
  game.time = 2000
  tick()
  expect(key).toEqual(pose('Key'))
  expect(gate.position.y).toBe(9)
  mutable.mockClear()
  tick()
  expect(mutable).not.toHaveBeenCalled()
  const rotor = pose('Rotor')
  scene.set(3, rotor)
  game.time = 3000
  tick()
  expect(rotor.rotation.y).toBeCloseTo(Math.SQRT1_2)
  setReveal(game, 'Rotor', false)
  setReveal(game, 'Gate', false, 'alice')
  setReveal(game, 'Key', false, 'alice')
  tick()
  expect(rotor).toEqual(pose('Rotor'))
  expect(gate).toEqual(pose('Gate'))
  expect(key.scale.x).toBe(0)
})
