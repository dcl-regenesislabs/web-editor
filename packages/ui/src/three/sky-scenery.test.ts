import * as THREE from 'three'
import { expect, it } from 'vitest'
import { terrainField, type TerrainOptions } from './model-terrain'
import { skyScenery } from './sky-scenery'
import { bridgeFrame } from './sky-islands'
import { MODEL_LIMITS } from './protocol'

const options: TerrainOptions = {
  size: [160, 224], seed: 16, winding: true,
  areas: [{ name: 'A', x: 80, height: 10, z: 25, radius: 14 }, { name: 'B', x: 35, height: 22, z: 105, radius: 12 }],
  paths: [{ from: 'A', to: 'B' }]
}

it('keeps sky detail inside the site and off the playable route, including bends', () => {
  const group = skyScenery(options)
  const box = new THREE.Box3().setFromObject(group)
  expect(box.min.x).toBeGreaterThanOrEqual(0)
  expect(box.min.z).toBeGreaterThanOrEqual(0)
  expect(box.max.x).toBeLessThanOrEqual(160)
  expect(box.max.z).toBeLessThanOrEqual(224)
  const { segments } = terrainField({ ...options, edge: 'open' })
  const { section } = bridgeFrame(segments[0])
  const ray = new THREE.Raycaster()
  ray.ray.direction.set(0, -1, 0)
  for (let i = 0; i <= 50; i++) {
    for (const side of [-1.9, 0, 1.9]) {
      const [x, y, z] = section(i / 50)(side)
      ray.ray.origin.set(x, 80, z)
      const hit = ray.intersectObject(group)[0]
      expect(hit.point.y).toBeLessThan(y - 0.05)
    }
  }
  expect(group.children.length).toBeLessThan(15)
})

it('leaves a view from the trailing camera through the starting island', () => {
  const group = skyScenery({ ...options, cameraSide: [0, -1] })
  group.updateMatrixWorld(true)
  const ray = new THREE.Raycaster()
  ray.ray.direction.set(0, -1, 0)
  for (let x = 78; x <= 82; x++) {
    for (let z = 11; z <= 39; z++) {
      ray.ray.origin.set(x, 30, z)
      expect(ray.intersectObject(group)[0].point.y).toBeLessThan(10)
    }
  }
})

it('batches long skyways within the GLB export budget', () => {
  const areas = Array.from({ length: 29 }, (_, i) => ({
    name: String(i), x: i % 2 ? 120 : 26, height: 14, z: 20 + i * 12, radius: 9
  }))
  const paths = areas.slice(1).map((b, i) => ({ from: areas[i].name, to: b.name }))
  const group = skyScenery({ ...options, size: [160, 384], areas, paths })
  let triangles = 0
  const materials = new Set<THREE.Material>()
  for (const part of group.children) {
    if (!(part instanceof THREE.Mesh)) throw Error('Expected baked scenery')
    triangles += (part.geometry.index?.count ?? part.geometry.attributes.position.count) / 3
    materials.add(part.material)
  }
  expect(triangles).toBeLessThan(MODEL_LIMITS.triangles)
  expect(materials.size).toBeLessThanOrEqual(MODEL_LIMITS.materials)
})
