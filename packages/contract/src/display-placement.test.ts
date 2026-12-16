import { expect, it } from 'vitest'
import { displayPlacement, fitDisplay } from './display-placement'

const scene = {
  scene: { base: '4,-1', parcels: ['4,-1', '4,0', '4,1'] },
  spawnPoints: [{ position: { x: 8, y: 0, z: 8 }, cameraTarget: { x: 8, y: 1, z: 20 } }]
}
const bounds = { min: { x: -4, y: 0, z: -4 }, max: { x: 4, y: 9, z: 4 } }

it('keeps the player outside a large display and checks all parcels under it', () => {
  const first = displayPlacement(scene)
  const placed = fitDisplay(scene, first, bounds)!
  expect(first.position.z).toBeLessThan(12)
  expect(placed.position.z).toBeGreaterThan(20)
  expect(placed.position.x).toBeCloseTo(6.8)
  expect(() => fitDisplay({ ...scene, scene: { base: '4,-1', parcels: ['4,-1', '4,1'] } }, first, bounds)).toThrow()
})
it('leaves small props, manual placement, scale and parenting untouched', () => {
  const initial = displayPlacement(scene)
  expect(
    fitDisplay(scene, initial, { min: { x: -0.1, y: 0, z: -0.2 }, max: { x: 0.1, y: 0.7, z: 0.2 } })
  ).toBeUndefined()
  for (const edit of [
    { parent: 514 },
    { scale: { x: 1, y: 2, z: 1 } },
    { position: { ...initial.position, x: 9 } },
    { rotation: { x: 0, y: 0, z: 0, w: 1 } }
  ]) {
    expect(fitDisplay(scene, { ...initial, ...edit }, bounds)).toBeUndefined()
  }
})
