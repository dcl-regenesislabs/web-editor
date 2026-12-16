import { expect, it } from 'vitest'
import * as T from 'three'
import { MODEL_LIMITS } from './protocol'
import { planDistrict, districtSample } from '@dcl-editor/contract'
import { terrainField } from './model-terrain'
import { architecture } from './district-architecture'
import { districtOptions, generateDistrict } from './district'
import { mergeStatic, singleSided, toSceneAxes } from './build-passes'

it('frames close city plazas beyond the focal pad without filling a natural landscape', () => {
  for (const depth of [56, 64, 128]) {
    for (const seed of [1, 2, 43]) {
      const input = { setting: 'city', approach: 'near', depth, seed, density: 1 }
      const { route, lots } = planDistrict(input)
      const focal = route[3]
      const back = lots.find((lot) => lot.x === focal.x && lot.yaw === 0)
      expect(back).toBeDefined()
      expect(back!.z - back!.depth / 2).toBeGreaterThan(focal.z + focal.radius)
      expect(back!.z).toBeLessThanOrEqual(focal.z + focal.radius + 7)
      expect(planDistrict({ ...input, setting: 'landscape' }).lots).toHaveLength(0)
    }
  }
})

it('takes long approaches to the landmark and keeps a close clearing unpaved', () => {
  for (const approach of ['vista', 'near']) {
    const plan = planDistrict({ setting: 'landscape', layout: 'switchback', approach })
    const field = terrainField(districtOptions(plan))
    const focal = plan.route[3]
    expect(field.sample(focal.x, focal.z).onPath > 0).toBe(approach === 'vista')
  }
})

it.each(['avenue', 'switchback', 'crescent'])('keeps the %s approach and landmark clear across seeds', (layout) => {
  for (const seed of [1, 2, 37, 43, 911]) {
    const input = { layout, seed, pond: layout !== 'avenue', rise: 4, theme: 'autumn' }
    const plan = planDistrict(input)
    const { route, lots, spec } = plan
    const ground = terrainField(districtOptions(plan))
    expect(planDistrict(spec)).toEqual(plan)
    expect(planDistrict({ ...spec, seed: seed + 1 }).lots).not.toEqual(lots)
    expect(lots.length).toBeGreaterThan(3)
    expect(ground.steepestPath).toBeLessThanOrEqual(0.6)
    const focus = route[3]
    for (const node of route) expect(ground.sample(node.x, node.z).h).toBeCloseTo(node.height)
    for (const lot of lots) {
      const dx = (lot.yaw ? lot.depth : lot.width) / 2,
        dz = (lot.yaw ? lot.width : lot.depth) / 2
      for (const side of [-1, 1])
        for (const end of [-1, 1]) {
          expect(ground.sample(lot.x + side * dx, lot.z + end * dz).h).toBeCloseTo(lot.height)
        }
      expect(
        Math.hypot(Math.max(0, Math.abs(lot.x - focus.x) - dx), Math.max(0, Math.abs(lot.z - focus.z) - dz))
      ).toBeGreaterThan(focus.radius)
      for (let z = lot.z - dz; z < Math.min(lot.z + dz, focus.z); z += 0.5) {
        const path = districtSample(route, z)
        expect(Math.abs(path.x - lot.x) - dx).toBeGreaterThan(plan.pathWidth / 2)
      }
      if (lot.yaw) expect(Math.sign(Math.sin(lot.yaw))).toEqual(Math.sign(lot.x - focus.x))
    }
  }
})

it.each([
  { layout: 'avenue', weather: 'rain', density: 1 },
  { layout: 'avenue', weather: 'rain', approach: 'near', density: 1, roof: 'dome' },
  { layout: 'switchback', roof: 'swept', weather: 'leaves', pond: true },
  { layout: 'crescent', weather: 'snow', window: 'bay' },
  { layout: 'switchback', weather: 'snow', theme: 'snow', roof: 'swept', window: 'lattice' }
])('batches repeated details and exports the moving $weather layer', (spec) => {
  const plan = planDistrict(spec)
  const map = new Map<string, T.MeshStandardMaterial>()
  for (const layer of [
    ...Array.from({ length: Math.ceil(plan.lots.length / 8) }, (_, i) => i),
    'street',
    'weather'
  ] as const) {
    const root = new T.Group()
    const clips: T.AnimationClip[] = []
    generateDistrict(
      root,
      clips,
      spec,
      layer,
      () => {
        throw Error('Unexpected terrain remesh')
      },
      (key, opts) => {
        const name = JSON.stringify([key, opts])
        const m = map.get(name) ?? new T.MeshStandardMaterial()
        map.set(name, m)
        return m
      }
    )
    toSceneAxes(root, clips)
    mergeStatic(root, clips)
    const materials = new Set<T.Material>()
    let triangles = 0,
      draws = 0
    root.traverse((node) => {
      if (!(node instanceof T.Mesh)) return
      materials.add(node.material)
      draws++
      triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3
      node.geometry.computeBoundingBox()
      if (!Number.isFinite(node.geometry.boundingBox.min.y)) throw Error('Bad bounds')
    })
    if (spec.theme === 'snow' && typeof layer === 'number')
      expect([...map.keys()].some((k) => k.includes('"snow"'))).toBe(true)
    expect(triangles).toBeGreaterThan(100)
    expect(triangles).toBeLessThan(100000)
    expect(materials.size).toBeLessThanOrEqual(16)
    expect(draws).toBeLessThan(65)
    if (layer === 'weather') {
      expect(clips[0].tracks[0].values[1]).not.toBe(clips[0].tracks[0].values[4])
      expect(root.getObjectByName('Drift')).toBeDefined()
    }
  }
})
it('separates street character from the shape of the road', () => {
  const layout = 'crescent'
  const city = planDistrict({ layout, facade: 'brick', roof: 'mansard' })
  const village = planDistrict({ ...city.spec, setting: 'village' })
  expect(city.spec.setting).toBe('city')
  expect(districtOptions(city).ground).toBe('cobblestone')
  expect(city.lots.every((l) => l.floors >= 2)).toBe(true)
  expect(village.pathWidth).toBeLessThan(city.pathWidth)
  expect(districtOptions(village).trees).toBeGreaterThan(0)
})
it('rejects invalid settings before expanding the layout', () => {
  for (const spec of [
    { seed: 2.3 },
    { depth: 2 },
    { theme: 'x' },
    { tile: 'bad' },
    { density: 4 },
    { rise: 31 },
    { border: 'bad' },
    { canopy: 1024 },
    { approach: 'bad' },
    { pond: 'yes' }
  ])
    expect(() => planDistrict(spec)).toThrow()
})

it('keeps thin wet patches on sloping paved streets', () => {
  const input = { setting: 'city', layout: 'crescent', weather: 'rain', rise: 4 }
  const field = terrainField(districtOptions(planDistrict(input)))
  const root = new T.Group()
  generateDistrict(
    root,
    [],
    input,
    'street',
    () => {
      throw Error('unexpected ground')
    },
    () => new T.MeshStandardMaterial()
  )
  let patches = 0
  root.traverse((node) => {
    if (!(node instanceof T.Mesh) || !node.material.transparent) return
    const { position, normal } = node.geometry.attributes
    for (let j = 0; j < position.count; j++) {
      const x = position.getX(j),
        z = position.getZ(j)
      expect(normal.getY(j)).toBeGreaterThan(0)
      const a = Math.floor(x),
        b = Math.floor(z),
        u = x - a,
        v = z - b
      const h = (dx: number, dz: number) => field.sample(a + dx, b + dz).h
      const y =
        u + v <= 1
          ? (1 - u - v) * h(0, 0) + u * h(1, 0) + v * h(0, 1)
          : (u + v - 1) * h(1, 1) + (1 - u) * h(0, 1) + (1 - v) * h(1, 0)
      expect(position.getY(j) - y).toBeCloseTo(0.009, 4)
    }
    patches += position.count
  })
  expect(patches).toBeGreaterThan(0)
})

it.each(['flowers', 'ferns', 'fans', 'crystals'])(
  'keeps %s outside the landmark in a landscape without houses',
  (border) => {
    const plan = planDistrict({
      setting: 'landscape',
      layout: 'switchback',
      border,
      approach: 'near',
      seed: 71,
      canopy: 0,
      pond: true,
      density: 1
    })
    const { route, lots, spec } = plan
    expect(lots).toHaveLength(0)
    expect(districtOptions(plan).trees).toBe(0)
    expect(planDistrict(spec)).toEqual(plan)
    const anchor = route[3]
    expect(anchor.z - route[0].z).toBeLessThan(20)
    const g = new T.Group()
    generateDistrict(
      g,
      [],
      spec,
      'street',
      () => {
        throw Error('ground')
      },
      () => new T.MeshStandardMaterial()
    )
    expect(g.children.length).toBeGreaterThan(4)
    if (border === 'flowers') {
      const tuft = g.children[0]
      expect(tuft.children.filter((arm) => arm.children.length > 2)).toHaveLength(3)
    }
    for (const c of g.children)
      expect(Math.hypot(c.position.x - anchor.x, c.position.z - anchor.z)).toBeGreaterThan(anchor.radius)
    toSceneAxes(g, [])
    singleSided(g)
    mergeStatic(g, [])
    expect(g.children.length).toBeLessThan(12)
    let triangles = 0
    g.traverse((child) => {
      if (child instanceof T.Mesh)
        triangles += (child.geometry.index?.count ?? child.geometry.attributes.position.count) / 3
    })
    expect(triangles).toBeLessThanOrEqual(MODEL_LIMITS.triangles)
  }
)

it.each(['switchback', 'avenue', 'crescent'])('brings the %s path straight across the level entrance', layout => {
  for (const [width, depth, radius] of [[48, 56, 8], [64, 64, 9], [192, 192, 14]]) {
    for (const setting of ['city', 'landscape', 'village']) {
      const plan = planDistrict({ layout, setting, alignedEntry: true, width, depth, radius, rise: Math.min(10, depth * .08), seed: 34 })
      expect(planDistrict(plan.spec)).toEqual(plan)
      const field = terrainField(districtOptions(plan))
      expect(field.steepestPath).toBeLessThanOrEqual(.6)
      const { x, y, z } = plan.entry!
      for (let d = 0; d <= radius; d += .25) {
        expect(districtSample(plan.route, z+d)).toEqual({ x, z: z+d, height: y })
        for (const offset of [-.75, 0, .75]) {
          expect(field.sample(x+offset,z+d).onPath).toBeGreaterThan(0)
          expect(field.heightAt(x + offset, z + d)).toBeCloseTo(y, 3)
        }
      }
    }
  }
})

it('breaks up domed city blocks while retaining the round village and landmark profiles', () => {
  const lot = { x: 0, z: 0, width: 7, depth: 5, height: 0, yaw: 0, floors: 3 }
  function shape(setting: string, variant: number) {
    const kit = architecture({ setting, roof: 'dome' }, () => new T.MeshStandardMaterial())
    const root = kit.building(new T.Group(), { ...lot, variant })
    const box = new T.Box3().setFromObject(root)
    let radius = 0
    root.traverse(node => {
      if (node instanceof T.Mesh && node.geometry instanceof T.SphereGeometry) radius = node.scale.x
    })
    return [box.max.x, radius]
  }
  const tower = shape('city', 0)
  expect(tower[0]).toBeLessThan(lot.width / 2)
  expect(tower[1]).toBe(lot.depth / 2)
  for (const variant of [2, 3]) {
    const [edge, radius] = shape('city', variant)
    expect(edge).toBeGreaterThan(lot.width / 2)
    expect(edge).toBeLessThan(lot.width / 2 + 0.3)
    expect(radius).toBeGreaterThan(1)
    expect(radius).toBeLessThan(2)
    expect(shape('village', variant)).toEqual(tower)
  }
})

it.each(['swept', 'gable', 'mansard', 'dome'])('keeps %s street views past the curb on flat land', roof => {
  const kit = architecture({ setting: 'city', roof }, () => new T.MeshStandardMaterial())
  const root = new T.Group()
  const row = kit.frontage(root, [1, 2, 3], [2, 4, 1], 42)
  row.updateMatrixWorld(true)
  const lots = row.children.filter(o => o instanceof T.Group)
  expect(lots).toHaveLength(3)
  const boxes = lots.map(g => new T.Box3().setFromObject(g))
  for (const [i, bounds] of boxes.entries()) {
    expect(bounds.min.x).toBeGreaterThan(1 - 13.5 + i * 9)
    expect(bounds.max.x).toBeLessThan(1 - 13.5 + (i + 1) * 9)
    expect(bounds.min.y).toBeGreaterThanOrEqual(2)
    expect(bounds.min.z).toBeGreaterThan(3)
    expect(bounds.max.z).toBeLessThan(14)
  }
  expect(boxes[1].max.y).toBeGreaterThan(boxes[0].max.y)
  expect(boxes[0].max.y).toBeGreaterThan(boxes[2].max.y)
  expect(() => kit.frontage(root, [0, 0, 0], [3, 0])).toThrow('floors')
  expect(() => kit.frontage(root, [0, 0, 0], [])).toThrow('buildings')
  expect(root.children).toHaveLength(1)
})

it('mixes full awnings, bare entrances and individual window shades across one street', () => {
  const kit = architecture({ setting: 'city' }, () => new T.MeshStandardMaterial())
  const row = kit.frontage(new T.Group(), [0, 0, 0], [2, 2, 2, 2], 0)
  const awnings = row.children.filter(o => o instanceof T.Group).map(lot =>
    lot.children.filter(o => o.children.some(piece => piece.rotation.x === -0.31)).length)
  expect(awnings).toEqual([0, 2, 0, 1])
})
