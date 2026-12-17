import { expect, it, vi } from 'vitest'
import { namedMovers } from '../runtime-modules/sceneNames'

const scene = vi.hoisted(() => new Map<number, { name: string; position: { x: number } }>())
vi.mock('@dcl/sdk/ecs', () => ({
  engine: {
    getComponentOrNull: () => ({}),
    getEntitiesWith: () => Array.from(scene, ([id, item]) => [id, { value: item.name }])
  },
  Transform: { has: (id: number) => scene.has(id), getOrNull: (id: number) => scene.get(id) }
}))

it('moves resolved props on the first tick and retains their rest poses when others arrive or respawn', () => {
  scene.set(1, { name: 'Arm', position: { x: 4 } })
  const tick = namedMovers(['Wheel', 'Arm'])
  const move = vi.fn()
  tick(0, move)
  expect(move).toHaveBeenCalledWith(1, expect.objectContaining({ position: { x: 4 } }), 1)
  scene.get(1)!.position.x = 20
  scene.set(2, { name: 'Wheel', position: { x: 8 } })
  move.mockClear()
  tick(500, move)
  expect(move.mock.calls.map(([id, base, i]) => [id, base.position.x, i])).toEqual([[2, 8, 0], [1, 4, 1]])
  scene.delete(1)
  scene.set(3, { name: 'Arm', position: { x: 6 } })
  tick(1000, move)
  expect(move).toHaveBeenLastCalledWith(3, expect.objectContaining({ position: { x: 6 } }), 1)
})
