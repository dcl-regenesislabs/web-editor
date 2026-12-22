import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as T from 'three'
import { districtSample, planDistrict } from '@dcl-editor/contract'
import { districtOptions, generateDistrict, strew } from './district'
import { surface } from './materials'
import { terrain, terrainField } from './model-terrain'

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', class {
    getContext() { return this }
    createImageData(w: number, h: number) { return { data: new Uint8ClampedArray(w * h * 4) } }
    putImageData() {}
  })
})
afterEach(() => vi.unstubAllGlobals())

const paint = () => new T.MeshStandardMaterial()
const custom = { ground: '#7a4a6e', path: '#b8b2a8', land: 'flat', textures: { path: 'metal-plate' }, sky: { zenith: '#101828', horizon: '#c05020' } }

function ground(input: unknown, looks = {}) {
  const root = new T.Group()
  const used: string[] = []
  const asked: { color?: T.ColorRepresentation; metalness?: number }[] = []
  const named = (name: string, options: { color?: T.ColorRepresentation; metalness?: number } = {}) => {
    used.push(name)
    asked.push(options)
    return Object.assign(paint(), { name })
  }
  const result = generateDistrict(root, [], input, 'ground', (options) => terrain(options, {
    ground: paint(), rock: paint(), path: paint(), shore: paint(), ...options.materials,
    water: paint(), lava: paint(), foam: new T.MeshBasicMaterial(), haze: new T.MeshBasicMaterial(),
    tree: () => { throw Error('A custom world brings its own trees') }
  }), named, looks)
  const materials = new Set<T.Material>()
  root.traverse((node) => { if (node instanceof T.Mesh) materials.add(node.material) })
  return { ...(result as { trees: number[][]; lamps: number[][] }), used, asked, materials }
}

it.each(['avenue', 'switchback', 'crescent'])('leaves the %s approach, lots and landmark view clear for the pieces designed for them', (layout) => {
  for (const seed of [1, 7, 43]) {
    const input = { layout, seed, alignedEntry: true, canopy: 30, custom }
    const { route, lots, pathWidth, arrival } = planDistrict(input)
    const target = route[route.length - 1]
    const { trees } = ground(input)
    expect(trees.length).toBeGreaterThan(8)
    for (const [x, , z] of trees) {
      if (z < target.z - target.radius) expect(Math.abs(x - districtSample(route, z).x)).toBeGreaterThan(pathWidth / 2 + 1)
      expect(Math.hypot(x - target.x, z - target.z)).toBeGreaterThan(target.radius + 1)
      if (z > arrival.z && z < target.z) expect(Math.abs(x - arrival.x)).toBeGreaterThan(3)
      for (const l of lots) expect(Math.max(Math.abs(x - l.x) - (l.yaw ? l.depth : l.width) / 2, Math.abs(z - l.z) - (l.yaw ? l.width : l.depth) / 2)).toBeGreaterThan(1)
    }
  }
})

it('keeps spots for tall pieces when the assistant turns the built-in trees off', () => {
  expect(ground({ seed: 7, canopy: 0, custom }).trees.length).toBeGreaterThan(8)
})

it('takes each surface from the world: a color, a library texture or a material written for it', () => {
  const input = { seed: 7, custom }
  expect(ground(input).used).toEqual(['metal-plate', 'metal-plate'])
  const lava = Object.assign(paint(), { name: 'Circuit' })
  expect(ground(input, { ground: lava }).materials).toContain(lava)
  expect(() => ground({ ...input, custom: { ...custom, textures: { path: 'cheese' } } })).toThrow('custom.textures takes')
  expect(() => planDistrict({ custom: { ground: '#ffffff' } })).toThrow('ground and path')
})

it.each([
  ['#6b4a30', '#6b4a30'],
  // paler than the scan: its own brightness, and no darker
  ['#fff4dc', '#9b8b6e']
])('brings a sand floor asked in %s to about %s and keeps it from looking metallic', (shade, seen) => {
  const { asked: [sand] } = ground({ seed: 7, custom: { ...custom, ground: shade, textures: { ground: 'sand' } } })
  const result = new T.Color(sand.color).multiply(new T.Color(surface('sand').average))
  const target = new T.Color(seen)
  for (const c of ['r', 'g', 'b'] as const) expect(Math.abs(result[c] - target[c])).toBeLessThan(0.06)
  expect(sand.metalness).toBe(0)
})

it('merges strewn pieces into one mesh per material on open ground within the triangle limit', () => {
  const input = { seed: 7, custom: { ...custom, land: 'hills' } }
  const plan = planDistrict(input)
  const height = terrainField(districtOptions(plan)).heightAt
  const root = new T.Group()
  const [stem, cap] = [paint(), paint()]
  const variants = [1, 2].map((size) => {
    const variant = new T.Group()
    for (const m of [stem, cap]) variant.add(new T.Mesh(new T.ConeGeometry(0.1, 0.3 * size, 4).translate(0, 0.15 * size, 0), m))
    return variant
  })
  const placed = strew(root, variants, input, { count: 500, triangles: 4000 })
  const meshes = root.children.filter((n): n is T.Mesh<T.BufferGeometry> => n instanceof T.Mesh)
  expect(placed).toBeGreaterThan(100)
  expect(meshes).toHaveLength(4)
  expect(meshes.reduce((sum, m) => sum + m.geometry.index!.count / 3, 0)).toBeLessThanOrEqual(4000)
  const p = meshes[0].geometry.getAttribute('position')
  for (let i = 0; i < p.count; i += 7) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    expect(Math.abs(y - height(x, z))).toBeLessThan(0.8)
    if (z < plan.route[3].z - 8) expect(Math.abs(x - districtSample(plan.route, z).x)).toBeGreaterThan(plan.pathWidth / 2)
  }
})

it('reports lamp spots at the height of the ground beside a steep path', () => {
  const input = { seed: 3, rise: 4, custom: { ...custom, land: 'hills', relief: 4 } }
  const height = terrainField(districtOptions(planDistrict(input))).heightAt
  const { lamps } = ground(input)
  expect(lamps.length).toBeGreaterThan(3)
  for (const [x, y, z] of lamps) expect(Math.abs(y - height(x, z))).toBeLessThan(0.02)
})
