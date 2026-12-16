import { expect, it } from 'vitest'
import { modelFraming, rememberBounds } from './model-framing'

const bounds = {
  min: { x: -0.15, y: 0, z: -0.15 },
  max: { x: 0.15, y: 0.4, z: 0.15 },
  size: { x: 0.3, y: 0.4, z: 0.3 }
}
const src = 'models/pot-01.glb'
const snapshot = {
  '5': {},
  '512': { Transform: { position: { x: 3, y: 1, z: 2 }, scale: { x: 2, y: 2, z: 2 } } },
  '513': { Transform: { parent: 512 }, GltfContainer: { src } }
}

it('frames the placed size of small models and follows their parent', () => {
  rememberBounds(src, bounds)
  const pose = modelFraming(snapshot, '513')!
  expect(pose.lookAt.x).toBeCloseTo(3)
  expect(pose.lookAt.y).toBeCloseTo(1.4)
  expect(pose.lookAt.z).toBeCloseTo(2)
  expect(pose.from.z).toBeGreaterThan(0)
  expect(pose.from.z).toBeLessThan(2)
  expect(pose.from.y).toBeGreaterThan(1.4)
  expect(modelFraming(snapshot, '512')).toBeUndefined()
  rememberBounds(src, null)
  expect(modelFraming(snapshot, '513')).toBeUndefined()
})

it('retains ordinary focus for scenery, unavailable origins and evicted exports', () => {
  rememberBounds(src, { ...bounds, size: { x: 100, y: 5, z: 5 } })
  expect(modelFraming(snapshot, '513')).toBeUndefined()
  rememberBounds(src, bounds)
  expect(modelFraming({ '513': snapshot['513'] }, '513')).toBeUndefined()
  for (let i = 0; i < 64; i++) rememberBounds(String(i), bounds)
  expect(modelFraming(snapshot, '513')).toBeUndefined()
})
