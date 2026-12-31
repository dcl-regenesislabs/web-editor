import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as T from 'three'
import { districtSample, districtSurfaces, planDistrict } from '@dcl-editor/contract'
import { districtOptions, generateDistrict, strew } from './district'
import { groundCover } from './district-cover'
import { surface } from './materials'
import { terrain, terrainField } from './model-terrain'
import { stripVertexColors, toSceneAxes } from './build-passes'

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', class {
    getContext() { return this }
    createImageData(w: number, h: number) { return { data: new Uint8ClampedArray(w * h * 4) } }
    pixels?: Uint8ClampedArray
    constructor(public width: number, public height: number) {}
    putImageData(image: ImageData) { this.pixels = image.data }
  })
})
afterEach(() => vi.unstubAllGlobals())

const paint = () => new T.MeshStandardMaterial()
const custom = { ground: '#7a4a6e', path: '#b8b2a8', land: 'flat', textures: { path: 'metal-plate' }, sky: { zenith: '#101828', horizon: '#c05020' } }

const trail = {
  seed: 77, width: 64, depth: 64, setting: 'landscape', custom: { ...custom, textures: {}, ground: '#528e83', path: '#eaa55c' },
  map: {
    areas: [{ name: 'Gate', x: 20, z: 7, height: 0, radius: 4 }, { name: 'Shore', x: 20, z: 57, height: 0, radius: 4 }],
    paths: [{ from: 'Gate', to: 'Shore', width: 3, bend: 7 }]
  }
}

function ground(input: unknown, looks = {}) {
  const root = new T.Group()
  const used: string[] = []
  const asked: { color?: T.ColorRepresentation; metalness?: number }[] = []
  const named = (name: string, options: { color?: T.ColorRepresentation; metalness?: number } = {}) => {
    used.push(name)
    asked.push(options)
    return Object.assign(paint(), { name })
  }
  const onGround = vi.fn(districtSurfaces)
  const result = generateDistrict(root, [], input, 'ground', (options) => terrain(options, {
    ground: paint(), rock: paint(), path: paint(), shore: paint(), ...options.materials,
    water: paint(), lava: paint(), foam: new T.MeshBasicMaterial(), haze: new T.MeshBasicMaterial(),
    tree: () => { throw Error('A custom world brings its own trees') }
  }), named, looks, onGround)
  const materials = new Set<T.Material>()
  root.traverse((node) => { if (node instanceof T.Mesh) materials.add(node.material) })
  return { ...(result as { trees: number[][]; lamps: number[][] }), used, asked, materials, root, onGround }
}

it('reports rebuilt terrain separately from the sky recorded in its script', () => {
  const { onGround } = ground(trail)
  expect(onGround).toHaveBeenCalledOnce()
  const surfaces = onGround.mock.results[0].value
  expect(surfaces).toMatchObject({ ground: trail.custom.ground, path: trail.custom.path, textures: {} })
  expect(surfaces).not.toHaveProperty('sky')
})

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

it.each(['coast', 'ridges', 'city'])('keeps the %s skyline outside the original playable area', skyline => {
  const input = { ...trail, custom: { ...trail.custom, rim: 0, skyline } }
  const { root } = ground(input)
  const horizon = root.getObjectByName('Skyline')
  if (!(horizon instanceof T.Group)) throw Error('Missing skyline')
  const plain = ground({ ...trail, custom: { ...trail.custom, rim: 0 } }).root
  expect(plain.getObjectByName('Skyline')).toBeUndefined()
  const boundary = (g: T.Group) => new T.Box3().setFromObject(g.getObjectByName('Perimeter_collider')!)
  const box = boundary(plain)
  expect(boundary(root)).toEqual(box)
  const repeat = ground(input).root.getObjectByName('Skyline')!
  expect(horizon.children).toHaveLength(2)
  let triangles = 0
  for (const [index, layer] of horizon.children.entries()) {
    const copy = repeat.children[index]
    if (!(layer instanceof T.Mesh) || !(copy instanceof T.Mesh)) throw Error('Missing skyline layer')
    const points = layer.geometry.getAttribute('position')
    const heights = new Set<number>()
    for (let i = 0; i < points.count; i++) {
      const p = new T.Vector3().fromBufferAttribute(points, i)
      if (!(p.x >= 0 && p.x <= 64 && p.z >= 0 && p.z <= 64 && p.y >= 0) || box.containsPoint(p.setY(1)))
        throw Error('Skyline outside the border strip')
      heights.add(Math.round(points.getY(i) * 10))
    }
    expect(heights.size).toBeGreaterThan(20)
    triangles += layer.geometry.getIndex().count / 3
    expect(copy.geometry.getAttribute('position').array).toEqual(points.array)
  }
  expect(triangles).toBeLessThan(2400)
})

it.each(['drop', 'open'])('keeps an intentional %s clear', edge => {
  const { root } = ground({ ...trail, custom: { ...trail.custom, skyline: 'ridges' }, map: { ...trail.map, edge } })
  expect(root.getObjectByName('Skyline')).toBeUndefined()
})

it('closes each waterline with headlands but leaves the side touching a clearing bare', () => {
  const edge = 'sea'
  const custom = { ...trail.custom, skyline: 'coast', rim: 0 }
  const area = { name: 'Dock', x: 32, z: 32, radius: 4, height: 4 }
  function rays(x: number) {
    const { root } = ground({ ...trail, custom, map: { edge, areas: [{ ...area, x }] } })
    const shoreline = root.getObjectByName('Skyline')!
    return [[1, 0], [0, -1], [0, 1], [-1, 0]].map(([dx, dz]) =>
      new T.Raycaster(new T.Vector3(32, 3.1, 32), new T.Vector3(dx, 0, dz)).intersectObject(shoreline).length > 0)
  }
  expect(rays(32)).toEqual([true, true, true, true])
  expect(rays(4)).toEqual([true, true, true, false])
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

it('blends planned colors across the painted ground and the plain trail', () => {
  const areas = trail.map.areas.map((a, i) => {
    const tint = i ? '#0000ff' : '#ff0000'
    return { ...a, atmosphere: { ground: tint, path: tint } }
  })
  const input = { ...trail, map: { ...trail.map, areas } }
  const painted = ground(input).root.getObjectByName('Terrain ground')
  const plain = ground({ ...input, custom: { ...input.custom, wear: 0 } }).root.getObjectByName('Terrain path')
  if (!(painted instanceof T.Mesh && plain instanceof T.Mesh)) throw Error('Missing surfaces')
  const { width, height, pixels } = painted.material.map.image
  const pixel = (z: number) => (Math.floor(z * height / 64) * width + width / 2) * 4
  expect(pixels[pixel(7)]).toBeGreaterThan(150)
  expect(pixels[pixel(57) + 2]).toBeGreaterThan(150)
  expect(Math.abs(pixels[pixel(32)] - pixels[pixel(32) + 2])).toBeLessThan(5)
  toSceneAxes(plain, [])
  expect(stripVertexColors(plain)).toEqual([])
  const map = plain.material.map.image
  const color = (z: number) => (Math.floor(z * map.height / 64) * map.width + Math.floor(20 * map.width / 64)) * 4
  expect(map.data[color(7)]).toBeGreaterThan(220)
  expect(map.data[color(57) + 2]).toBeGreaterThan(220)
  const stone = ground({ ...input, custom }).root.getObjectByName('Terrain path')
  if (!(stone instanceof T.Mesh)) throw Error('Missing scanned path')
  expect(stripVertexColors(stone)).toEqual([])
  expect(stone.material.name).toBe('metal-plate')
})

it('frames the first approach and clusters tall props along the walk without more copies', () => {
  const input = { ...trail, canopy: 24, map: { ...trail.map, face: [20, 15] } }
  const { trees } = ground(input)
  const field = terrainField(districtOptions(planDistrict(input)))
  const verge = trees.map(([x, , z]) => field.along(x, z, field.segments[0]).d)
  expect(trees).toHaveLength(24)
  expect(verge.filter(d => d < 8).length).toBeGreaterThanOrEqual(8)
  expect(trees.some(([x, , z]) => x < 17 && z < 16)).toBe(true)
  expect(trees.some(([x, , z]) => x > 23 && z < 16)).toBe(true)
  expect(trees.some(([x, , z]) => Math.abs(x - 20) < 2 && z > 7 && z < 15)).toBe(false)
})

it('paints a winding trail on the exported ground without changing its shape or mirroring its bends', () => {
  const { root } = ground(trail)
  const path = root.getObjectByName('Terrain path')
  const grass = root.getObjectByName('Terrain ground')
  if (!(path instanceof T.Mesh && grass instanceof T.Mesh)) throw Error('Missing trail')
  expect(path.material).toBe(grass.material)
  const { width, height, pixels } = path.material.map.image
  const red = (x: number) => pixels[(Math.floor(height / 2) * width + Math.floor(x * width / 64)) * 4]
  expect(red(27)).toBeGreaterThan(175)
  expect(red(20)).toBeLessThan(140)
  expect(red(37)).toBeLessThan(140)
  expect(new Set([14, 15, 16, 17, 18, 19, 20].map(red)).size).toBeGreaterThan(3)
  const plain = ground({ ...trail, custom: { ...trail.custom, wear: 0 } }).root.getObjectByName('Terrain path')
  if (!(plain instanceof T.Mesh)) throw Error('Missing plain trail')
  expect(path.geometry.getAttribute('position').array).toEqual(plain.geometry.getAttribute('position').array)
  expect(path.geometry.getAttribute('uv').array).not.toEqual(plain.geometry.getAttribute('uv').array)
  toSceneAxes(root, [])
  const p = path.geometry.getAttribute('position'), uv = path.geometry.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    expect(uv.getX(i)).toBeCloseTo(-p.getX(i) / 64)
    expect(uv.getY(i)).toBeCloseTo(p.getZ(i) / 64)
  }
})

it('layers low and mid-height growth around the same canopy sites without adding copies', () => {
  const input = { ...trail, canopy: 24 }
  const { trees } = ground(input)
  const root = new T.Group()
  const plant = new T.Mesh(new T.CircleGeometry(0.4, 4).rotateX(-Math.PI / 2), paint())
  expect(strew(root, [plant], input, { count: 240 })).toBe(240)
  const p = (root.children[0] as T.Mesh).geometry.getAttribute('position')
  const clumps = Array.from({ length: 240 }, (_, i) => ({
    x: p.getX(i * 6), z: p.getZ(i * 6),
    radius: Math.hypot(p.getX(i * 6 + 1) - p.getX(i * 6), p.getZ(i * 6 + 1) - p.getZ(i * 6))
  }))
  const layered = trees.filter(([x, , z]) => {
    const group = clumps.filter(c => Math.hypot(c.x - x, c.z - z) < 2.5)
    return group.some(c => c.radius > 0.56) && group.some(c => c.radius < 0.45)
  })
  expect(layered.length).toBeGreaterThanOrEqual(16)
})

it('blends the rock palette into slopes and leaves the level play area alone', () => {
  function pixels(rock: string) {
    const scene = ground({ ...trail, custom: { ...trail.custom, rock, rim: 9 } })
    const mesh = scene.root.getObjectByName('Terrain ground')
    if (!(mesh instanceof T.Mesh)) throw Error('Missing ground')
    return mesh.material.map.image.pixels as Uint8ClampedArray
  }
  const warm = pixels('#ea4040'), cool = pixels('#3040ce')
  const delta = (x: number) => {
    const index = (512 * 1024 + x * 16) * 4
    return warm[index] - cool[index]
  }
  expect(delta(20)).toBe(0)
  expect(Math.max(...[1, 2, 3, 4, 5, 6, 7, 8].map(delta))).toBeGreaterThan(40)
})

it('seats broad low clumps against the slope while preserving their shape', () => {
  const input = { ...trail, custom: { ...trail.custom, land: 'hills', relief: 4 } }
  const field = terrainField(districtOptions(planDistrict(input)))
  const root = new T.Group()
  const disk = new T.Mesh(new T.CircleGeometry(0.45, 6).rotateX(-Math.PI / 2), paint())
  const count = strew(root, [disk], input, { count: 300, near: 0 })
  const p = (root.children[0] as T.Mesh).geometry.getAttribute('position')
  const center = new T.Vector3(), edge = new T.Vector3()
  let error = 0
  for (let i = 0; i < p.count; i += 8) {
    center.fromBufferAttribute(p, i)
    const radius = edge.fromBufferAttribute(p, i + 1).distanceTo(center)
    for (let k = 1; k <= 6; k++) {
      edge.fromBufferAttribute(p, i + k)
      expect(edge.distanceTo(center)).toBeCloseTo(radius, 4)
      error += Math.abs(edge.y - field.heightAt(edge.x, edge.z))
    }
  }
  expect(count).toBe(300)
  expect(error / (count * 6)).toBeLessThan(0.018)
})

it('keeps upright scenery off steep rim faces', () => {
  const input = { ...trail, canopy: 24, custom: { ...trail.custom, rim: 12, land: 'hills', relief: 2 } }
  const plan = planDistrict(input)
  const field = terrainField(districtOptions(plan))
  const plants = groundCover(plan, field, Array<number>(250).fill(0), [0.5], 0, 37)
  const { trees } = ground(input)
  expect(plants).toHaveLength(250)
  expect(trees).toHaveLength(24)
  const rise = (x: number, z: number, r: number) => Math.max(
    ...[[r, 0], [-r, 0], [0, r], [0, -r]].map(([dx, dz]) => Math.abs(field.heightAt(x + dx, z + dz) - field.heightAt(x, z)))
  )
  expect(Math.max(...plants.map(({ x, z, scale }) => rise(x, z, scale * 0.5)))).toBeLessThan(0.3)
  expect(Math.max(...trees.map(([x, , z]) => rise(x, z, 0.6)))).toBeLessThan(0.4)
})

it('places clusters along curved verges without letting wide props spill into the path', () => {
  const field = terrainField(districtOptions(planDistrict(trail)))
  const root = new T.Group()
  const n = strew(root, [new T.Mesh(new T.CircleGeometry(0.65, 6).rotateX(-Math.PI / 2), paint())], trail, { count: 120 })
  const p = (root.children[0] as T.Mesh).geometry.getAttribute('position')
  let beside = 0
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i)
    const gap = field.along(x, z, field.segments[0]).d - 2.25
    expect(gap).toBeGreaterThan(0)
    if (i % 8 === 0 && z > 14 && z < 50 && gap < 4) beside++
  }
  expect(n).toBe(120)
  expect(beside).toBeGreaterThan(25)
})

it('favors a different motif near each end of a route and preserves the per-variant budget', () => {
  const root = new T.Group()
  const variants = [3, 6].map(n => new T.Mesh(new T.CircleGeometry(0.2, n).rotateX(-Math.PI / 2), paint()))
  const placed = strew(root, variants, trail, { count: 200, near: 1, triangles: 900 })
  expect(placed).toBe(200)
  for (const [i, mesh] of root.children.entries()) {
    if (!(mesh instanceof T.Mesh)) throw Error('Missing group')
    const p = mesh.geometry.getAttribute('position')
    const stride = i ? 8 : 5
    expect(p.count / stride).toBe(100)
    let local = 0
    for (let j = 0; j < p.count; j += stride) if (i ? p.getZ(j) > 32 : p.getZ(j) < 32) local++
    expect(local).toBeGreaterThan(60)
  }
})

it('places wide crowns on low islands while keeping their trunks above water', () => {
  const areas = [{ name: 'Beach', x: 32, z: 18, height: 3.6, radius: 7 }, { name: 'Cove', x: 31, z: 45, height: 3.8, radius: 6 }]
  const input = { ...trail, custom: { ...trail.custom, land: 'flat' }, canopy: 22, map: { edge: 'sea', areas } }
  const { trees } = ground(input)
  const field = terrainField(districtOptions(planDistrict(input)))
  expect(trees).toHaveLength(22)
  for (const [x, , z] of trees) {
    for (const [dx, dz] of [[0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]]) {
      expect(field.heightAt(x + dx, z + dz)).toBeGreaterThan(field.seaLevel)
    }
  }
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

it('keeps automatic ground cover within the exported mesh budget, including back faces', () => {
  const leaf = new T.Mesh(new T.PlaneGeometry(0.3, 0.4, 24, 24), new T.MeshStandardMaterial({ side: T.DoubleSide }))
  const root = new T.Group()
  const placed = strew(root, [leaf], trail, { count: 600, fit: true })
  expect(placed).toBeGreaterThan(0)
  const mesh = root.children[0]
  if (!(mesh instanceof T.Mesh)) throw Error('Missing cover')
  const bytes = mesh.geometry.getAttribute('position').count * 32 + mesh.geometry.index.array.byteLength
  expect(bytes * 2).toBeLessThan(20 * 1024 * 1024)
  expect(mesh.geometry.index.count / 3 * 2).toBeLessThanOrEqual(24_000)
})

it('scatters dense variants without an implicit triangle cutoff and honors a supplied target', () => {
  const flower = new T.Mesh(new T.SphereGeometry(0.12, 32, 16), paint())
  const spread = (triangles?: number) => strew(new T.Group(), [flower], { seed: 7, custom }, { count: 100, triangles })
  expect(spread()).toBe(100)
  expect(spread(96_000)).toBe(100)
  expect(spread(9600)).toBe(10)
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
