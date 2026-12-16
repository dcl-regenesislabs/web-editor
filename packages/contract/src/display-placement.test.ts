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

it('scales only untouched showcases uniformly, accounting for footing and plot boundaries', () => {
  const first = displayPlacement(scene)
  const prop = { min: { x: -0.1, y: -0.01, z: -0.1 }, max: { x: 0.1, y: 0.4, z: 0.1 } }
  const placed = fitDisplay(scene, first, prop, true)!
  expect(placed.scale).toEqual({ x: 4.02, y: 4.02, z: 4.02 })
  expect(placed.position.y).toBeCloseTo(0.0402)
  const wide = { min: { x: -0.24, y: 0, z: -0.05 }, max: { x: 0.24, y: 0.19, z: 0.05 } }
  const exhibit = fitDisplay(scene, first, wide, true)!
  expect(exhibit.position.x + 0.25 * exhibit.scale!.x).toBeLessThan(7.2)
  expect(fitDisplay(scene, { ...first, parent: 512 }, prop, true)).toBeUndefined()
  expect(fitDisplay(scene, { ...first, scale: { x: 1, y: 2, z: 1 } }, prop, true)).toBeUndefined()
  expect(fitDisplay(scene, { ...first, position: { ...first.position, x: 4 } }, prop, true)).toBeUndefined()
  expect(fitDisplay(scene, first, { ...prop, min: { ...prop.min, y: -0.4 } }, true)).toBeUndefined()
  const edge = { ...scene, scene: { ...scene.scene, parcels: ['4,-1'] },
    spawnPoints: [{ ...scene.spawnPoints[0], position: { x: 8, y: 0, z: 13.4 } }] }
  expect(() => fitDisplay(edge, displayPlacement(edge), prop, true)).toThrow('No usable')
})
