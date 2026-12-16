import * as T from 'three'
import { expect, it } from 'vitest'
import { planDistrict } from '@dcl-editor/contract'
import { plantingSites, grassTuft } from './trail-plants'
import { districtOptions, generateDistrict } from './district'
import { terrainField } from './model-terrain'
import { mergeStatic, singleSided, toSceneAxes } from './build-passes'
import { MODEL_LIMITS } from './protocol'
import { craft } from './craft'

it.each(['switchback', 'crescent', 'avenue'])('reserves ferns for both the %s approach and the clearing', (layout) => {
  for (const seed of [1, 51, 761340, 2147483647]) {
    const plan = planDistrict({
      setting: 'landscape',
      density: 0.9,
      layout,
      border: 'ferns',
      radius: 9,
      seed,
      pond: true,
      alignedEntry: true
    })
    const start = plan.route[0],
      focal = plan.route[plan.route.length - 1]
    const field = terrainField(districtOptions(plan))
    const sites = plantingSites(plan)
    expect(plantingSites(plan)).toEqual(sites)
    expect(sites.filter((p) => p.z < start.z + 10).length).toBeGreaterThan(4)
    expect(sites.filter((p) => Math.hypot(p.x - focal.x, p.z - focal.z) < focal.radius + 3.8).length).toBeGreaterThan(
      15
    )
    for (const { x, z, size } of sites) {
      expect(field.sample(x, z).onPath).toBeLessThanOrEqual(-size * 0.82 + 0.00001)
      expect(Math.hypot(x - focal.x, z - focal.z)).toBeGreaterThan(focal.radius)
      if (plan.pond) expect(Math.hypot(x - plan.pond.x, z - plan.pond.z)).toBeGreaterThan(plan.pond.radius)
    }
  }
})

it.each(['ferns', 'flowers', 'fans', 'crystals'])(
  'fits full-density %s and rain into the street layer after batching',
  (border) => {
    const root = new T.Group()
    generateDistrict(
      root,
      [],
      {
        seed: 7,
        border,
        setting: 'village',
        depth: 192,
        width: 128,
        weather: 'rain',
        layout: 'switchback',
        density: 1,
        alignedEntry: true
      },
      'street',
      () => {
        throw Error('unexpected')
      },
      () => new T.MeshStandardMaterial()
    )
    toSceneAxes(root, [])
    singleSided(root)
    mergeStatic(root, [])
    let triangles = 0
    root.traverse((child) => {
      if (child instanceof T.Mesh)
        triangles += (child.geometry.index?.count ?? child.geometry.attributes.position.count) / 3
    })
    expect(triangles).toBeLessThanOrEqual(MODEL_LIMITS.triangles)
  }
)

it('grows the same seeded blades in custom models with a grounded base and mapped tips', () => {
  const mesh = craft(new T.Group(), []).grass(new T.Group(), 0x688d35, [0, 0, 0], 0.36, 0.45, 32, 7)
  const geo = mesh.geometry
  expect(geo.attributes.position.array).toEqual(grassTuft(0.36, 0.45, 32, 7).attributes.position.array)
  expect(geo.attributes.position.count).toBe(160)
  expect(geo.attributes.uv.count).toBe(160)
  expect(geo.index?.count).toBe(288)
  geo.computeBoundingBox()
  expect(geo.boundingBox?.min.y).toBe(0)
  expect(geo.boundingBox?.max.y).toBeLessThanOrEqual(0.45)
  expect(() => grassTuft(1, 1, 300)).toThrow('blades')
})
