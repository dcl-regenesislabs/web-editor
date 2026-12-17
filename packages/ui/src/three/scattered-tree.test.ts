import * as T from 'three'
import { expect, it } from 'vitest'
import { planDistrict } from '@dcl-editor/contract'
import { scatteredTree, type TreeKind } from './model-nature'
import { terrain, type TerrainMaterials } from './model-terrain'
import { mergeStatic, singleSided, toSceneAxes } from './build-passes'
import { MODEL_LIMITS } from './protocol'
import { districtOptions } from './district'

function grove(kind: TreeKind) {
  const bark = new T.MeshStandardMaterial()
  const leaves = new T.MeshStandardMaterial({ side: kind === 'cactus' ? T.FrontSide : T.DoubleSide })
  const materials: TerrainMaterials = {
    plants: { leaf: leaves, sprig: leaves },
    rock: bark,
    ground: bark,
    shore: bark,
    path: bark,
    water: bark,
    lava: bark,
    haze: bark,
    foam: bark,
    tree: (part, triangles) => {
      const variant = scatteredTree({ ...part, kind: part.kind ?? kind, trunkMaterial: bark, leafMaterial: leaves }, triangles)
      mergeStatic(variant, [], 2)
      return variant
    }
  }
  return materials
}

it.each(['broadleaf', 'conifer', 'bare', 'palm', 'cactus'] as const)(
  'preserves the grove and keeps dense %s terrain exportable',
  (kind) => {
    const options = districtOptions(
      planDistrict({
        setting: 'landscape',
        seed: 3,
        width: 96,
        depth: 96,
        canopy: 96,
        rise: 2,
        layout: 'switchback',
        alignedEntry: true
      })
    )
    const { group } = terrain({ ...options, boulders: 80 }, grove(kind))
    expect(group.children.filter((c) => c instanceof T.Group)).toHaveLength(96)
    toSceneAxes(group, [])
    singleSided(group)
    mergeStatic(group, [])
    let triangles = 0
    group.traverse((c) => {
      if (c instanceof T.Mesh) {
        triangles += (c.geometry.index?.count ?? c.geometry.attributes.position.count) / 3
        c.geometry.computeBoundingBox()
        expect(Number.isFinite(c.geometry.boundingBox.max.y)).toBe(true)
      }
    })
    expect(triangles).toBeLessThanOrEqual(MODEL_LIMITS.triangles)
  }
)

it('plants mixed tropical cover without blocking the trail, changing the ground or exceeding the export budget', () => {
  const options = {
    size: [96, 96] as [number, number], seed: 12, trees: 96, boulders: 18, grove: 'Plaza', tree: 'palm' as const,
    areas: [{ name: 'Camp', x: 48, z: 15, radius: 9, height: 0 }, { name: 'Plaza', x: 48, z: 80, radius: 9, height: 3 }],
    paths: [{ from: 'Camp', to: 'Plaza' }], sightline: ['Camp', 'Plaza'] as [string, string]
  }
  const materials = grove('palm')
  const plain = terrain(options, materials)
  const { group, trails, heightAt } = terrain({ ...options, understory: true }, materials)
  expect(trails).toEqual(plain.trails)
  const plants = group.children.filter(c => c instanceof T.Mesh && c.material === materials.plants!.leaf)
  expect(plants.length).toBeGreaterThan(120)
  for (const plant of plants) {
    const { x, y, z } = plant.position
    expect(y + 0.04 * plant.scale.x).toBeCloseTo(heightAt(x, z))
    if (z > 15 && z < 80) expect(Math.abs(x - 48)).toBeGreaterThan(4.94 + plant.scale.x)
    for (const area of options.areas) expect(Math.hypot(x - area.x, z - area.z)).toBeGreaterThan(area.radius + plant.scale.x)
  }
  const trees = group.children.filter(c => c instanceof T.Group)
  for (const side of [-1, 1]) {
    const flank = trees.filter(({ position: p }) => (p.x - 48) * side > 0 && Math.abs(p.x - 48) < 13 && p.z >= 24 && p.z <= 56)
    expect(flank.length).toBeGreaterThanOrEqual(4)
  }
  for (const tree of trees) {
    const { x, z } = tree.position
    if (z > 15 && z < 80) expect(Math.abs(x - 48)).toBeGreaterThan(7.94)
    const box = new T.Box3().setFromObject(tree)
    expect(Math.min(box.min.x, box.min.z, 96 - box.max.x, 96 - box.max.z)).toBeGreaterThanOrEqual(-0.001)
  }
  toSceneAxes(group, [])
  singleSided(group)
  mergeStatic(group, [])
  let triangles = 0
  group.traverse(node => {
    if (node instanceof T.Mesh) triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3
  })
  expect(triangles).toBeLessThanOrEqual(MODEL_LIMITS.triangles)
})

it('builds a ninety-tree planned game terrain with level spawn and goal', () => {
  const { group, heightAt } = terrain(
    {
      size: [90, 60],
      trees: 90,
      seed: 8,
      base: 2,
      areas: [
        { name: 'Spring', x: 20, z: 20, radius: 6, height: 1 },
        { name: 'Ridge', x: 60, z: 14, radius: 7, height: 4 }
      ],
      paths: [{ from: 'Spring', to: 'Ridge' }],
      winding: true
    },
    grove('broadleaf')
  )
  expect(group.children.filter((c) => c instanceof T.Group)).toHaveLength(90)
  expect(heightAt(20, 20)).toBeCloseTo(1)
  expect(heightAt(60, 14)).toBeCloseTo(4)
})
