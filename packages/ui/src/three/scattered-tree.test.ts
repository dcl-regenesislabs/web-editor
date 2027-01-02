import * as T from 'three'
import { expect, it } from 'vitest'
import { planDistrict } from '@dcl-editor/contract'
import { tree, type TreeKind } from './model-nature'
import { terrain, type TerrainMaterials } from './model-terrain'
import { mergeStatic, singleSided, toSceneAxes } from './build-passes'
import { MODEL_VERTEX_LIMIT } from './protocol'
import { districtOptions } from './district'

function grove(kind: TreeKind) {
  const bark = new T.MeshStandardMaterial()
  const leaves = new T.MeshStandardMaterial({ side: kind === 'cactus' ? T.FrontSide : T.DoubleSide })
  const materials: TerrainMaterials = {
    rock: bark,
    ground: bark,
    shore: bark,
    path: bark,
    water: bark,
    lava: bark,
    haze: bark,
    foam: bark,
    tree: (part) => {
      const variant = tree({ ...part, kind, trunkMaterial: bark, leafMaterial: leaves })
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
    let vertices = 0, triangles = 0
    group.traverse((c) => {
      if (c instanceof T.Mesh) {
        vertices += c.geometry.attributes.position.count
        triangles += (c.geometry.index?.count ?? c.geometry.attributes.position.count) / 3
        c.geometry.computeBoundingBox()
        expect(Number.isFinite(c.geometry.boundingBox.max.y)).toBe(true)
      }
    })
    if (kind === 'palm') expect(triangles).toBeGreaterThan(96 * 1900)
    expect(vertices).toBeLessThan(MODEL_VERTEX_LIMIT)
  }
)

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
