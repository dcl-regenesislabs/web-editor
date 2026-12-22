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
  return { ...(result as { trees: number[][]; lamps: number[][] }), used, asked, materials, root }
}

it('keeps players on a raised game map on all four sides and at the corners, including during a jump', () => {
  const areas = [{ name: 'Picnic', x: 32, z: 14, height: 0, radius: 6 }]
  const input = { width: 64, depth: 48, seed: 940996355, setting: 'landscape',
    custom: { ...custom, land: 'hills', rim: 5 }, map: { areas } }
  const { root } = ground(input)
  const boundary = root.getObjectByName('Perimeter_collider')
  expect(boundary).toBeInstanceOf(T.Mesh)
  const field = terrainField(districtOptions(planDistrict(input)))
  expect(field.heightAt(64, 24)).toBeGreaterThan(4)
  for (const x of [0, 32, 64]) for (const z of [0, 24, 48]) {
    if (x === 32 && z === 24) continue
    const direction = new T.Vector3(x - 32, 0, z - 24)
    for (const y of [0.5, field.heightAt(x, z) + 6]) {
      const ray = new T.Raycaster(new T.Vector3(32, y, 24), direction.normalize())
      const { point } = ray.intersectObject(boundary!)[0]
      expect(Math.min(point.x, point.z, 64 - point.x, 48 - point.z)).toBeCloseTo(1.25)
    }
  }
  expect(new T.Raycaster(new T.Vector3(32, 10, 24), new T.Vector3(0, -1, 0)).intersectObject(boundary!)).toEqual([])
  expect(ground({ ...input, map: { areas, edge: 'open' } }).root.getObjectByName('Perimeter_collider')).toBeUndefined()
  expect(ground({ custom }).root.getObjectByName('Perimeter_collider')).toBeUndefined()
})

it('keeps edge clearings and the spawn inside the perimeter even on small maps', () => {
  const areas = [{ name: 'Camp', x: 3, z: 3, height: 0, radius: 2.5 }]
  const map = { areas, spawn: [0.5, 3] }
  const { root } = ground({ width: 16, depth: 16, setting: 'landscape', custom: { ...custom, rim: 0 }, map })
  const box = new T.Box3().setFromObject(root.getObjectByName('Perimeter_collider')!)
  expect(box.min.x).toBeCloseTo(0.15)
  expect(box.min.z).toBeCloseTo(0.5)
  expect(box.max.x).toBeCloseTo(14.75)
})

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

it('keeps lamps, crowns and undergrowth out of angled lanes and away from each other', () => {
  const input = { seed: 7, layout: 'switchback', canopy: 30, custom, alignedEntry: true }
  const field = terrainField(districtOptions(planDistrict(input)))
  const { trees, lamps } = ground(input)
  expect(lamps.length).toBeGreaterThan(2)
  const clearance = (x: number, z: number) => Math.min(...field.segments.map(s => field.along(x, z, s).d - s.w / 2))
  for (const [x, , z] of lamps) expect(clearance(x, z)).toBeGreaterThan(0.4)
  for (const [x, , z] of trees) {
    expect(clearance(x, z)).toBeGreaterThan(1.7)
    for (const [lx, , lz] of lamps) expect(Math.hypot(lx - x, lz - z)).toBeGreaterThan(2.05)
  }
  const root = new T.Group()
  strew(root, [new T.Mesh(new T.CircleGeometry(0.1, 3), paint())], input, { count: 500 })
  const p = (root.children[0] as T.Mesh).geometry.getAttribute('position')
  for (let i = 0; i < p.count; i += 5) expect(clearance(p.getX(i), p.getZ(i))).toBeGreaterThan(0.3)
})

it.each([[0, 1], [1, 0]])('keeps the opening camera clear of scattered scenery when facing %i,%i', (dx, dz) => {
  const spawn = [32 - 25 * dx, 32 - 25 * dz]
  const face = [spawn[0] + dx * 5, spawn[1] + dz * 5]
  const areas = [{ name: 'Cart', x: spawn[0] + dx * 3, z: spawn[1] + dz * 3, radius: 5, height: 0 }]
  const map = { areas, spawn, face }
  const input = { seed: 1382507232, width: 64, depth: 64, setting: 'landscape', custom, map, canopy: 24 }
  const root = new T.Group()
  const copies = strew(root, [new T.Mesh(new T.CircleGeometry(0.1, 3), paint())], input, { count: 600 })
  expect(copies).toBe(600)
  const p = (root.children[0] as T.Mesh).geometry.getAttribute('position')
  function clearance(x: number, z: number) {
    const behind = (spawn[0] - x) * dx + (spawn[1] - z) * dz
    return behind > 0 && behind <= 4.5 ? Math.abs((x - spawn[0]) * dz - (z - spawn[1]) * dx) : Infinity
  }
  for (let i = 0; i < p.count; i += 5) expect(clearance(p.getX(i), p.getZ(i))).toBeGreaterThan(1)
  for (const [x, , z] of ground(input).trees) expect(clearance(x, z)).toBeGreaterThan(2.5)
})

it('rejects an underwater game plan before changing the scene', () => {
  const isle = { name: 'Isle', x: 8, z: 8, radius: 4, height: 1 }
  const map = { edge: 'sea', areas: [isle] }
  expect(() => planDistrict({ setting: 'landscape', custom, map })).toThrow(/Isle.*3\.3/)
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
  expect(meshes).toHaveLength(2)
  expect(meshes.reduce((sum, m) => sum + m.geometry.index!.count / 3, 0)).toBeLessThanOrEqual(4000)
  const p = meshes[0].geometry.getAttribute('position')
  for (let i = 0; i < p.count; i += 7) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)]
    expect(Math.abs(y - height(x, z))).toBeLessThan(0.8)
    if (z < plan.route[3].z - 8) expect(Math.abs(x - districtSample(plan.route, z).x)).toBeGreaterThan(plan.pathWidth / 2)
  }
})

it('counts each variant and its back faces and gives cover orders distinct, reproducible positions', () => {
  const scatter = (seed: number) => {
    const root = new T.Group()
    const material = new T.MeshStandardMaterial({ side: T.DoubleSide })
    const variants = [47, 9].map(sides => new T.Mesh(new T.CircleGeometry(0.1, sides), material))
    const count = strew(root, variants, { seed: 7, custom }, { triangles: 100, seed })
    const meshes = root.children.filter((node): node is T.Mesh<T.BufferGeometry> => node instanceof T.Mesh)
    expect(count).toBe(1)
    expect(meshes.reduce((n, mesh) => n + mesh.geometry.index!.count * 2 / 3, 0)).toBe(94)
    return meshes[0].geometry.getAttribute('position').array
  }
  expect(scatter(5)).toEqual(scatter(5))
  expect(scatter(6)).not.toEqual(scatter(5))
})

it('reports lamp spots at the height of the ground beside a steep path', () => {
  const input = { seed: 3, rise: 4, custom: { ...custom, land: 'hills', relief: 4 } }
  const height = terrainField(districtOptions(planDistrict(input))).heightAt
  const { lamps } = ground(input)
  expect(lamps.length).toBeGreaterThan(3)
  for (const [x, y, z] of lamps) expect(Math.abs(y - height(x, z))).toBeLessThan(0.02)
})

it('paints the picnic game around all five paths, including the cross trail and two ways back', () => {
  const areas = [
    { name: 'Picnic', x: 32, z: 14, height: 1, radius: 8 },
    { name: 'Orchard', x: 13, z: 32, height: 3, radius: 7 },
    { name: 'Chimes', x: 49, z: 32, height: 3, radius: 7 },
    { name: 'Starcrest', x: 32, z: 51, height: 6, radius: 7 }
  ]
  const paths = [[0, 1], [0, 2], [1, 2], [2, 3], [1, 3]].map(([a, b], i) => ({
    from: areas[a].name, to: areas[b].name, width: i === 2 ? 3 : 4
  }))
  const features = [{ kind: 'mesa', x: 39, z: 83, radius: 24, height: 14 }, { kind: 'spire', x: 87, z: 43, radius: 26, height: 18 }]
  const input = {
    width: 128, depth: 128, seed: 26, setting: 'landscape', canopy: 24,
    custom: { ground: '#91cf85', path: '#f8cea3', rim: 8, sky: { zenith: '#77bcdf', horizon: '#ffddb1' } },
    map: { areas, paths, features, winding: false, spawn: [32, 10], face: [32, 14] }
  }
  const plan = planDistrict(input)
  expect(plan.route).toEqual(areas)
  expect(plan.arrival).toMatchObject({ x: 32, z: 10, height: 1 })
  expect(plan.cameraTarget).toMatchObject({ x: 32, z: 14 })
  expect(planDistrict(plan.spec)).toEqual(plan)
  const options = districtOptions(plan)
  expect(options).toMatchObject({ areas, paths, features, size: [128, 128], winding: false, trees: 0, boulders: 0 })
  expect(options.sightline).toBeUndefined()
  const field = terrainField(options)
  for (const a of areas) {
    expect(field.heightAt(a.x, a.z)).toBeCloseTo(a.height)
    expect(field.sample(a.x, a.z).onPath).toBeGreaterThan(0)
  }
  const { trees, used, lamps } = ground(input)
  expect(used).toEqual([])
  expect(lamps).toEqual([])
  expect(trees).toHaveLength(24)
  for (const [x, y, z] of trees) {
    expect(field.heightAt(x, z)).toBeCloseTo(y, 0)
    expect(areas.every(a => field.distance(a, x, z) > 1.5)).toBe(true)
    expect(field.segments.every(s => field.along(x, z, s).d > s.w / 2 + 1.5)).toBe(true)
  }
})
