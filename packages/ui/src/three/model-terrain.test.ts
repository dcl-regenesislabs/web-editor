import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { terrain, terrainField, type TerrainArea, type TerrainFeature, type TerrainOptions } from './model-terrain'
import type { TreeKind } from './model-nature'

const materials = {
  ground: new THREE.MeshStandardMaterial(), rock: new THREE.MeshStandardMaterial(), path: new THREE.MeshStandardMaterial(),
  water: new THREE.MeshStandardMaterial(), shore: new THREE.MeshStandardMaterial(), lava: new THREE.MeshStandardMaterial(),
  haze: new THREE.MeshBasicMaterial(), foam: new THREE.MeshBasicMaterial(),
  tree: () => new THREE.Group()
}
const world = (extra: Partial<TerrainOptions> = {}): TerrainOptions => ({
  size: [96, 96], seed: 3,
  areas: [{ name: 'Camp', x: 20, z: 20, radius: 8, height: 0 }, { name: 'Peak', x: 70, z: 70, radius: 8, height: 9 }],
  paths: [{ from: 'Camp', to: 'Peak' }],
  ...extra
})

describe('addons.terrain', () => {
  it('keeps paving through a junction but clears destination pads', () => {
    const [first, last] = world().areas!
    const { sample } = terrainField(world({ areas: [{ ...first, through: true }, last] }))
    expect(sample(20, 20).onPath).toBeGreaterThan(0)
    expect(sample(70, 70).onPath).toBeLessThan(0)
  })

  it('keeps each area flat at its height and ramps its paths between them', () => {
    const t = terrain(world(), materials)
    for (const [x, z] of [[20, 20], [24, 17], [15, 22]]) expect(t.heightAt(x, z)).toBeCloseTo(0, 5)
    for (const [x, z] of [[70, 70], [74, 66]]) expect(t.heightAt(x, z)).toBeCloseTo(9, 5)
    const middle = t.heightAt(45, 45)
    expect(middle).toBeGreaterThan(2)
    expect(middle).toBeLessThan(7)
  })

  it('refuses a path too steep to walk, naming both areas', () => {
    const steep = world({ areas: [{ name: 'Camp', x: 20, z: 20, radius: 8, height: 0 }, { name: 'Peak', x: 40, z: 20, radius: 8, height: 9 }] })
    expect(() => terrain(steep, materials)).toThrow(/Camp to Peak is too steep/)
  })

  it('puts water over a lake with its bed below the surface', () => {
    const t = terrain(world({ base: 2, areas: [...world().areas!, { name: 'Pond', x: 70, z: 20, radius: 8, height: 2, lake: true }] }), materials)
    const water = t.group.getObjectByName('Water Pond')
    expect(water?.position.y).toBeCloseTo(1.75, 5)
    expect(t.heightAt(70, 20)).toBeLessThan(water!.position.y)
  })

  it('refuses areas outside the land and paths to unknown areas', () => {
    expect(() => terrain(world({ areas: [{ name: 'Far', x: 200, z: 10, radius: 5, height: 0 }], paths: [] }), materials)).toThrow(/outside/)
    expect(() => terrain(world({ paths: [{ from: 'Camp', to: 'Nowhere' }] }), materials)).toThrow(/not in areas/)
  })

  // a script's typo must come back as a message it can act on, not NaN ground or a TypeError from deep inside
  it('refuses a feature with no position', () => {
    const volcano = { kind: 'volcano', radius: 10, height: 10 } as TerrainFeature
    expect(() => terrain(world({ features: [volcano] }), materials)).toThrow(/volcano .*outside/)
  })

  it('refuses an area with no position', () => {
    const camp = { name: 'Camp', radius: 6, height: 0 } as TerrainArea
    expect(() => terrain(world({ areas: [camp], paths: [] }), materials)).toThrow(/Camp .*outside/)
  })

  it('refuses two areas of one name, which a path could not tell apart', () => {
    expect(() => terrain(world({ areas: [...world().areas!, { name: 'Camp', x: 50, z: 50, radius: 4, height: 1 }] }), materials)).toThrow(/Camp .*twice/)
  })

  it('refuses an unknown tree kind, even with no trees to grow', () => {
    expect(() => terrain(world({ tree: 'oak' as TreeKind }), materials)).toThrow(/kind is one of broadleaf/)
  })

  it('accepts any cliff steepness from all rock to none', () => {
    expect(() => terrain(world({ cliff: 0 }), materials)).not.toThrow()
    expect(() => terrain(world({ cliff: 50 }), materials)).not.toThrow()
    expect(() => terrain(world({ cliff: Number.NaN }), materials)).toThrow(/cliff/)
  })

  it('refuses a rim, blend or path width that would leave heights undefined', () => {
    expect(() => terrain(world({ rim: { height: 8, width: 0 } }), materials)).toThrow(/rim width/)
    expect(() => terrain(world({ areas: [{ name: 'Camp', x: 20, z: 20, radius: 6, height: 2, blend: 0 }], paths: [] }), materials)).toThrow(/blend/)
    expect(() => terrain(world({ paths: [{ from: 'Camp', to: 'Peak', width: 0 }] }), materials)).toThrow(/path width/)
  })

  it('makes an island: the coast runs under the sea, the areas stay dry and a volcano rises with lava in its crater', () => {
    const t = terrain({
      size: [96, 96], seed: 3, edge: 'sea', horizon: {},
      areas: [{ name: 'Beach', x: 30, z: 48, radius: 6, height: 3.8 }],
      features: [{ kind: 'volcano', x: 60, z: 48, radius: 20, height: 18 }]
    }, materials)
    const sea = t.group.getObjectByName('Water sea')!
    for (const [x, z] of [[1, 48], [48, 1], [95, 60]]) expect(t.heightAt(x, z)).toBeLessThan(sea.position.y)
    // a Sea given this depth puts its darkest layer on the seabed off the coast, not under it
    expect(t.sea!.level - t.sea!.depth).toBeCloseTo(t.heightAt(0, 48), 1)
    expect(t.heightAt(30, 48)).toBeCloseTo(3.8, 5)
    expect(t.group.getObjectByName('Horizon')).toBeDefined()
    expect(t.group.getObjectByName('Surf')).toBeDefined()
    expect(t.heightAt(60 + 20 * 0.4, 48)).toBeGreaterThan(sea.position.y + 8)
    expect(t.group.getObjectByName('Lava')!.position.y).toBeGreaterThan(sea.position.y + 8)
    expect(() => terrain({ size: [96, 96], edge: 'sea', areas: [{ name: 'Reef', x: 30, z: 48, radius: 6, height: 2.5 }] }, materials)).toThrow(/under the sea/)
  })
})

it('frames a level clearing with trees inside the rim and leaves the center open', () => {
  const focus = {name: 'Clearing', x: 32, z: 27, height: 0, radius: 6}
  const field = terrain({
    size: [64,64], relief: 0, seed: 804, trees: 10, grove: focus.name,
    areas:[focus], rim: { height: 6, width: 8 }
  },materials)
  const trees=field.group.children.filter(child => child instanceof THREE.Group)
  expect(trees.length).toBeGreaterThanOrEqual(10)
  const distances=trees.map(({position:p})=>Math.hypot(p.x-focus.x,p.z-focus.z))
  expect(Math.min(...distances)).toBeGreaterThan(focus.radius+2.99)
  expect(distances.filter(d=>d<focus.radius+7.2).length).toBeGreaterThanOrEqual(6)
})

it('leaves the direct view to a destination open even where the trail bends away', () => {
  const field = terrain({
    size: [64,64], seed: 87, trees: 36, base: 2, sightline: ['Entry', 'Gate'],
    areas: [{name:'Entry',x:32,z:8,height:2,radius:2}, {name:'Gate',x:32,z:54,height:2,radius:5}]
  }, materials)
  const trunks = field.group.children.filter(c => c instanceof THREE.Group).map(c => c.position)
  expect(trunks.length).toBeGreaterThan(15)
  for(const p of trunks) if(p.z>=8 && p.z<=54) expect(Math.abs(p.x-32)).toBeGreaterThanOrEqual(3.8)
})

it('frames both sides of a woodland walk while keeping trunks separated', () => {
  const start = { name: 'Entry', x: 32, z: 9, height: 0, radius: 2 }
  const end = { name: 'Clearing', x: 32, z: 48, height: 2, radius: 7 }
  const field = terrain({
    size: [64, 64], seed: 91, trees: 25, grove: end.name, areas: [start, end],
    paths: [{ from: start.name, to: end.name, width: 4 }]
  }, materials)
  const trunks = field.group.children.filter(c => c instanceof THREE.Group).map(c => c.position)
  expect(trunks).toHaveLength(25)
  for (const sign of [-1, 1]) {
    const flanking = trunks.filter(p => p.z > 9 && p.z < 40 && sign * (p.x - 32) > 5 && sign * (p.x - 32) < 9)
    expect(flanking.length).toBeGreaterThanOrEqual(4)
  }
  for (const p of trunks) for (const q of trunks) {
    if (p !== q) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThanOrEqual(3)
  }
})
