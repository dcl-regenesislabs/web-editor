import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { terrain, terrainField, type TerrainArea, type TerrainFeature, type TerrainOptions } from './model-terrain'
import { mergeStatic } from './build-passes'
import { scatteredTree, type TreeKind } from './model-nature'
import { MODEL_LIMITS } from './protocol'
import { jetRow, readTraps, trapContacts } from '../../../kit/runtime-modules/pure/trap'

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
  it('covers the full marked lane during a burst and leaves a timed run to the stripe', () => {
    const areas = [
      { name: 'Bridge', x: 40, z: 72, height: 5, radius: 9 },
      { name: 'Ledge', x: 40, z: 128, height: 12, radius: 6 },
      { name: 'Keep', x: 60, z: 190, height: 13, radius: 10 }
    ]
    for (const width of [3, 4, 7]) {
      const options = world({ size: [128, 224], areas, seed: 4242, raceTrails: true, gradedTrails: true, raceExits: true,
        paths: [{ from: 'Bridge', to: 'Ledge' }, { from: 'Keep', to: 'Ledge', width, bend: -6 }] })
      expect(terrain(options, materials).exits?.[0].vents).toBeUndefined()
      const t = terrain({ ...options, jetRows: ['Ledge'] }, materials)
      const exit = t.exits![0]
      const vents = exit.vents!
      expect(vents?.length).toBeGreaterThan(2)
      expect(t.group.children.filter(m => m.name === 'Trail vent')).toHaveLength(vents.length * 2)
      const row = readTraps(JSON.parse(JSON.stringify(jetRow('Ledge', vents, 0))))
      const dx = 20 / Math.hypot(20, 62), dz = 62 / Math.hypot(20, 62)
      const hits = (across: number, along: number, ms: number) => {
        const x = 40 + dx * along + dz * across, z = 128 + dz * along - dx * across
        return trapContacts(row, ms, ['runner'], () => ({ x, y: t.heightAt(x, z), z })).length
      }
      for (let across = -width / 2; across <= width / 2; across += 0.1) {
        expect(hits(across, 5.5, 599)).toBe(0)
        expect(hits(across, 5.5, 600)).toBe(1)
        expect(hits(across, 5.5, 1800)).toBe(0)
      }
      for (let ms = 0; ms < 1200; ms += 50) expect(hits(0, ms / 100, 1800 + ms)).toBe(0)
      expect(vents.every(([x, , z]) => Math.hypot(x - exit.x, z - exit.z) > exit.radius + 1)).toBe(true)
    }
  })

  it('budgets the fork posts before choosing tree detail without removing the forest', () => {
    const areas = [
      { name: 'Start', x: 64, z: 20, height: 2, radius: 10 },
      { name: 'Bridge', x: 40, z: 72, height: 5, radius: 9 },
      { name: 'Hall', x: 84, z: 120, height: 9, radius: 10 },
      { name: 'Ledge', x: 40, z: 128, height: 12, radius: 6 },
      { name: 'Keep', x: 60, z: 190, height: 13, radius: 10 }
    ]
    const leafMaterial = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })
    const t = terrain({
      size: [128, 224], areas, winding: true, seed: 4242, grove: 'Keep', trees: 40, boulders: 18,
      style: 'terraces', relief: 4, edge: 'rim', clearTrailViews: true, gradedTrails: true, raceExits: true,
      raceTrails: true, sightline: ['Start', 'Bridge', 'Keep'], pennants: ['Bridge', 'Hall', 'Ledge'],
      paths: [[0, 1], [1, 2], [1, 3], [2, 4], [3, 4]].map(([a, b]) => ({ from: areas[a].name, to: areas[b].name }))
    }, { ...materials, tree: (o, n) => scatteredTree({ ...o, kind: 'broadleaf', trunkMaterial: materials.rock, leafMaterial }, n) })
    let total = 0
    t.group.traverse(o => {
      if (o instanceof THREE.Mesh) total += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3 *
        (o.material.side === THREE.DoubleSide ? 2 : 1)
    })
    expect(t.pennants).toBe(true)
    expect(t.group.children.filter(o => o instanceof THREE.Group && !o.userData.pennant)).toHaveLength(40)
    expect(total).toBeLessThanOrEqual(MODEL_LIMITS.triangles)
  })

  it('marks the measured outbound lane on either path orientation without a second collision surface', () => {
    const areas = [
      { name: 'Start', x: 32, z: 16, radius: 8, height: 0 },
      { name: 'Bells', x: 32, z: 50, radius: 7, height: 1 },
      { name: 'Finish', x: 32, z: 104, radius: 8, height: 6 }
    ]
    for (const reverse of [true, false]) {
      const edge = reverse ? { from: 'Finish', to: 'Bells', bend: -5 } : { from: 'Bells', to: 'Finish', bend: 5 }
      const options = world({ size: [64, 128], areas, raceTrails: true, gradedTrails: true,
        paths: [{ from: 'Start', to: 'Bells' }, edge] })
      expect(terrain(options, materials).exits).toBeUndefined()
      const t = terrain({ ...options, raceExits: true }, materials)
      expect(t.exits).toHaveLength(1)
      const [line] = t.exits!
      expect(line.area).toBe('Bells')
      expect(line.x).toBeGreaterThan(32)
      expect(line.z).toBeCloseTo(61.8)
      expect(line.y).toBeCloseTo(t.heightAt(line.x, line.z))
      const surface = t.group.children.filter(o => o.name.startsWith('Terrain '))
      t.group.updateMatrixWorld(true)
      for (const dz of [-1.03, 0.01, 1.03]) {
        const hits = new THREE.Raycaster(new THREE.Vector3(line.x, 40, line.z + dz),
          new THREE.Vector3(0, -1, 0)).intersectObjects(surface)
        expect(hits).toHaveLength(1)
        expect(hits[0].object.name).toBe(Math.abs(dz) < 0.1 ? 'Terrain trim' : 'Terrain path')
        expect(hits[0].point.y).toBeCloseTo(t.heightAt(line.x, line.z + dz), 4)
      }
    }
  })

  it('keeps the sampled race surface walkable through off-grid bends over steep ground', () => {
    const areas = [
      { name: 'Start', x: 64, z: 20, radius: 10, height: 2 },
      { name: 'Fork', x: 64, z: 80, radius: 12, height: 4 },
      { name: 'West', x: 40, z: 140, radius: 12, height: 7 },
      { name: 'East', x: 100, z: 130, radius: 6, height: 6 },
      { name: 'Finish', x: 64, z: 200, radius: 12, height: 10 }
    ]
    const paths = [[0, 1], [1, 2], [2, 4], [1, 3], [3, 4]].map(([a, b]) => ({ from: areas[a].name, to: areas[b].name }))
    const field = terrainField({ size: [128, 224], style: 'ridges', relief: 4, seed: 4127, edge: 'rim',
      features: [{ kind: 'volcano', x: 14, z: 70, radius: 22, height: 28 }],
      winding: true, raceTrails: true, areas, paths })
    const { heightAt } = field
    let steepest = 0
    for (const s of field.segments) {
      const dx = s.b.x - s.a.x, dz = s.b.z - s.a.z
      const length = Math.hypot(dx, dz)
      for (let z = 0.13; z < field.D; z += 0.5) for (let x = 0.17; x < field.W; x += 0.5) {
        const along = ((x - s.a.x) * dx + (z - s.a.z) * dz) / length
        if (along < s.a.radius - 1 || along > length - s.b.radius + 1 || field.along(x, z, s).d > s.w / 2 - 0.25) continue
        const h = heightAt(x, z)
        const slope = Math.hypot(heightAt(x + 0.025, z) - h, heightAt(x, z + 0.025) - h) / 0.025
        steepest = Math.max(steepest, slope)
      }
    }
    expect(steepest).toBeGreaterThan(0)
    expect(steepest).toBeLessThanOrEqual(0.6)
  })

  it('sets two race edges into the ramp through a bend and into each landing', () => {
    const options = world({ size: [128, 224], style: 'ridges', relief: 6, seed: 37,
      areas: [{ name: 'Camp', x: 64, z: 20, radius: 12, height: 2 },
        { name: 'Peak', x: 64, z: 112, radius: 12, height: 12 }],
      paths: [{ from: 'Camp', to: 'Peak', bend: 12, width: 5 }] })
    const plain = terrain(options, materials)
    expect(plain.group.getObjectByName('Terrain trim')).toBeUndefined()
    const t = terrain({ ...options, raceTrails: true }, materials)
    const trim = t.group.getObjectByName('Terrain trim')
    expect(trim).toBeDefined()
    if (!trim) return
    const surface = t.group.children.filter(obj => /^Terrain (path|ground|rock|trim)$/.test(obj.name))
    t.group.updateMatrixWorld(true)
    const cast = (x: number, z: number) => new THREE.Raycaster(new THREE.Vector3(x, 40, z),
      new THREE.Vector3(0, -1, 0)).intersectObjects(surface)
    for (const [x, z] of [[64, 29], [76, 66], [64, 103]]) {
      expect(cast(x, z)[0].object.name).toBe('Terrain path')
      for (const sign of [-1, 1]) {
        const edge = x + sign * 2.4
        const [hit] = cast(edge, z)
        expect(hit.object).toBe(trim)
        expect(hit.point.y).toBeCloseTo(t.heightAt(edge, z), 4)
      }
    }
    expect(cast(64, 66)[0].object.name).not.toBe('Terrain path')
    for (let z = 27.13; z < 104; z += 0.73) {
      const u = Math.max(0, Math.min(1, (z - 32) / 68))
      for (const side of [-1.98, 0.03, 1.97]) {
        const x = 64 + 192 * u ** 2 * (1 - u) ** 2 + side
        const hits = cast(x, z)
        expect(hits).toHaveLength(1)
        expect(hits[0].point.y).toBeCloseTo(t.heightAt(x, z), 4)
        expect(Math.abs(hits[0].face!.normal.y)).toBeGreaterThan(0.85)
      }
    }
  })

  it.each([false, true])('marks a race choice at both ends without blocking the lanes (sky %s)', skyIslands => {
    const areas = [{ name: 'Hub', x: 48, z: 15 }, { name: 'West', x: 26, z: 76 }, { name: 'East', x: 72, z: 70 }]
      .map(p => ({ ...p, height: 8, radius: 10 }))
    const paths = [{ from: 'West', to: 'Hub' }, { from: 'Hub', to: 'East' }]
    const options = world({ skyIslands, areas, paths, winding: true })
    const t = terrain({ ...options, pennants: ['Hub', 'East', 'West'] }, materials)
    expect(t.pennants).toBe(true)
    expect(t.trails).toEqual(terrain(options, materials).trails)
    t.group.updateMatrixWorld(true)
    const posts = t.group.children.filter(p => p.userData.pennant)
    for (const [name, side] of [['Sun', 1], ['Moon', -1]] as const) {
      const matching = posts.filter(p => p.userData.pennant === name)
      expect(matching.some(p => p.position.z < 30 && (p.position.x - 48) * side > 0)).toBe(true)
      expect(matching.some(p => p.position.z > 50 && (p.position.x - 48) * side > 0)).toBe(true)
    }
    for (const p of posts) {
      expect(t.heightAt(p.position.x, p.position.z)).toBeCloseTo(p.position.y)
      expect(t.markerSites().every(([x, , z]) => Math.hypot(p.position.x - x, p.position.z - z) > 4)).toBe(true)
    }
    for (const area of areas.slice(1)) {
      const direction = new THREE.Vector3(area.x - 48, 0, area.z - 15).normalize()
      for (const offset of [-1.8, 0, 1.8]) {
        const ray = new THREE.Raycaster(new THREE.Vector3(48 + offset * direction.z, 9.2, 15 - offset * direction.x), direction)
        expect(ray.intersectObjects(posts)).toHaveLength(0)
      }
    }
    const surfaces = t.group.children.length - posts.length
    mergeStatic(t.group, [])
    expect(t.group.children).toHaveLength(surfaces + 3)
  })

  it('omits both cues if only one exit fits', () => {
    const t = terrain(world({ pennants: ['Camp', 'Peak', 'Missing'] }), materials)
    expect(t.pennants).toBeUndefined()
    expect(t.group.children.some(p => p.userData.pennant)).toBe(false)
  })

  it('paints both arms of a level fork without lifting the lane or paving the shortcut', () => {
    const areas = [{ name: 'Station', x: 30, z: 30 }, { name: 'Dry dock', x: 130, z: 30 },
      { name: 'Cranes', x: 30, z: 110 }].map(p => ({ ...p, height: 0, radius: 12 }))
    const t = terrain({ size: [176, 176], edge: 'open', relief: 0, areas, trees: 0, boulders: 0,
      paths: areas.slice(1).map(a => ({ from: 'Station', to: a.name })), winding: false }, materials)
    t.group.updateMatrixWorld(true)
    for (const [x, z, surface] of [[80, 30, materials.path], [30, 70, materials.path], [80, 70, materials.ground]] as const) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 10, z), new THREE.Vector3(0, -1, 0))
      const [hit] = ray.intersectObject(t.group)
      expect(hit.point.y).toBeCloseTo(0)
      expect((hit.object as THREE.Mesh).material).toBe(surface)
    }
    expect(t.markerSites().length).toBeGreaterThan(2)
  })

  it('leaves air below floating islands and supports both landings, markers and a winding uphill deck', () => {
    const areas = [{ name: 'Camp', x: 20, z: 48, radius: 10, height: 12 }, { name: 'Peak', x: 76, z: 48, radius: 10, height: 18 }]
    const options = world({ skyIslands: true, areas, paths: [{ from: 'Camp', to: 'Peak', width: 4, bend: 6 }] })
    const t = terrain(options, materials)
    expect(t.heightAt(20, 48)).toBe(12)
    expect(t.heightAt(48, 48)).toBe(0)
    expect(t.heightAt(48, 42)).toBeCloseTo(15.025)
    const night = terrain({ ...options, nightTrails: true }, materials)
    const deck = night.group.getObjectByName('Bridge decks') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
    expect(deck.material.emissive.getHex()).toBe(0x1c2741)
    expect(materials.path.emissive.getHex()).toBe(0)
    expect(night.trails).toEqual(t.trails)
    for (const x of [29.9, 30, 66, 66.1]) for (const z of [46.1, 49.9]) expect(t.heightAt(x, z)).toBeGreaterThan(12)
    expect(t.markerSites().length).toBeGreaterThan(0)
    for (const [x, y, z] of [...t.markerSites(), ...t.trails[0].points]) expect(t.heightAt(x, z)).toBeCloseTo(y)
    const up = new THREE.Raycaster(new THREE.Vector3(20, 0, 48), new THREE.Vector3(0, 1, 0))
    const hit = up.intersectObject(t.group)[0]
    expect(hit.point.y).toBeGreaterThan(0)
    expect(hit.point.y).toBeLessThan(12)
    for (const mesh of t.group.children) {
      if (!(mesh instanceof THREE.Mesh)) throw Error('Expected a mesh')
      for (const attr of ['position', 'uv', 'normal']) expect(mesh.geometry.getAttribute(attr).array.every(Number.isFinite)).toBe(true)
    }
    expect(() => terrain({ ...options, paths: [], areas: [areas[0], { ...areas[1], x: 42, height: 12 }] }, materials)).toThrow('air between')
  })

  it('keeps forked wetland trails, landings and route markers above the animated water', () => {
    const level = 1.5
    const areas = [
      { name: 'Camp', x: 82, z: 25, radius: 10, height: 2 },
      { name: 'Mill', x: 42, z: 166, radius: 12, height: 2 },
      { name: 'Lock', x: 143, z: 178, radius: 12, height: 3 }
    ]
    const t = terrain({ size: [192, 240], seed: 11, edge: 'rim', base: 0.7, relief: 0.45, floodLevel: level,
      winding: true, areas, paths: areas.slice(1).map(a => ({ from: 'Camp', to: a.name })) }, materials)
    expect(t.sea).toBeNull()
    for (const a of areas) expect(t.heightAt(a.x, a.z)).toBe(a.height)
    for (const trail of t.trails) for (const [, y] of trail.points) expect(y).toBeGreaterThan(level)
    expect(t.markerSites().length).toBeGreaterThan(6)
    for (const [, y] of t.markerSites()) expect(y).toBeGreaterThan(level)
    for (const x of [63, 102]) expect(t.heightAt(x, 26)).toBeLessThan(level)
  })

  it('marks both forks before filling longer stretches and keeps markers off the walking line', () => {
    const options = world({ size: [192, 240], winding: true, areas: [
      { name: 'Fork', x: 96, z: 26, radius: 10, height: 2 },
      { name: 'Left', x: 45, z: 215, radius: 12, height: 21 },
      { name: 'Right', x: 160, z: 112, radius: 8, height: 8 }
    ], paths: [{ from: 'Fork', to: 'Left' }, { from: 'Fork', to: 'Right' }] })
    const ground = terrain(options, materials)
    const before = structuredClone(ground.trails)
    const sites = ground.markerSites()
    expect(sites.length).toBeGreaterThan(10)
    expect(sites[0][0]).toBeLessThan(96)
    expect(sites[1][0]).toBeGreaterThan(96)
    const { segments, along } = terrainField(options)
    for (const [x, y, z] of sites) {
      expect(y).toBeCloseTo(ground.heightAt(x, z))
      for (const path of segments) expect(along(x, z, path).d).toBeGreaterThanOrEqual(2)
    }
    expect(ground.trails).toEqual(before)
    expect(ground.markerSites()).toEqual(sites)
  })

  it('keeps a trail between grid lines visible across a 512 m landscape', () => {
    const options = world({ size: [512, 512], nightTrails: true, areas: [
      { name: 'Camp', x: 32, z: 255, height: 4, radius: 16 },
      { name: 'Peak', x: 480, z: 255, height: 28, radius: 16 }
    ] })
    const ground = terrain(options, materials)
    const path = ground.group.getObjectByName('Terrain path')
    expect(path).toBeDefined()
    if (!path) return
    for (let x = 50; x < 464; x += 15) {
      const ray = new THREE.Raycaster(new THREE.Vector3(x, 100, 255), new THREE.Vector3(0, -1, 0))
      const [hit] = ray.intersectObject(path)
      expect(hit.point.y).toBeCloseTo(ground.heightAt(x, 255), 4)
    }
  })

  it('reveals the exits at night without changing the walk or lighting other gravel', () => {
    const day = terrain(world(), materials)
    const options = world({ nightTrails: true })
    const night = terrain(options, materials)
    expect(night.trails).toEqual(day.trails)
    const { sample } = terrainField(options)
    expect(sample(20, 20).onPath).toBeLessThan(0)
    expect(sample(24, 24).onPath).toBeGreaterThan(0)
    expect(terrainField(world()).sample(24, 24).onPath).toBeLessThan(0)
    const path = night.group.getObjectByName('Terrain path') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
    expect(path.material.emissive.getHex()).toBe(0x1c2741)
    expect(materials.path.emissive.getHex()).toBe(0)
  })

  it.each([-9, 0, 9, undefined])('returns walk targets on the actual ramp for bend %s', bend => {
    const options = world({ winding: true, paths: [{ from: 'Camp', to: 'Peak', width: 3, bend }] })
    const ground = terrain(options, materials)
    const field = terrainField(options)
    const trail = ground.trails[0]
    expect(trail).toMatchObject({ from: 'Camp', to: 'Peak', width: 3 })
    expect(trail.points.length).toBeGreaterThan(2)
    for (const [i, [x, y, z]] of trail.points.entries()) {
      expect(ground.heightAt(x, z)).toBeCloseTo(y)
      const next = trail.points[i + 1]
      if (!next) break
      for (let step = 0; step <= 10; step++) {
        const t = step / 10
        const sample = field.along(x + t * (next[0] - x), z + t * (next[2] - z), field.segments[0])
        expect(sample.d).toBeLessThan(trail.width / 2)
      }
    }
  })

  it('does not invent an exposed ramp between overlapping flat clearings', () => {
    const [a, b] = world().areas!
    const ground = terrain(world({ areas: [a, { ...b, x: 30, z: 20, height: a.height }] }), materials)
    expect(ground.trails[0].points).toEqual([])
  })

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

it('leaves the direct view to each destination open even where the trails bend away', () => {
  const field = terrain({
    size: [64,64], seed: 87, trees: 36, base: 2, sightline: ['Entry', 'Gate', 'Mill'],
    areas: [{name:'Entry',x:32,z:8,height:2,radius:2}, {name:'Gate',x:32,z:54,height:2,radius:5},
      {name:'Mill',x:5,z:8,height:2,radius:3}]
  }, materials)
  const trunks = field.group.children.filter(c => c instanceof THREE.Group).map(c => c.position)
  expect(trunks.length).toBeGreaterThan(15)
  for(const p of trunks) if(p.z>=8 && p.z<=54) expect(Math.abs(p.x-32)).toBeGreaterThanOrEqual(3.8)
  for(const p of trunks) if(p.x>=5 && p.x<=32) expect(Math.abs(p.z-8)).toBeGreaterThanOrEqual(3.8)
})

it('keeps both direct views at a later fork clear of trees while retaining a forest', () => {
  const field = terrain({
    size: [96, 96], seed: 18, trees: 92, base: 2, sightline: ['Entry', 'Fork'], clearTrailViews: true,
    areas: [
      { name: 'Entry', x: 12, z: 10, height: 2, radius: 4 },
      { name: 'Fork', x: 12, z: 42, height: 2, radius: 4 },
      { name: 'Tower', x: 12, z: 88, height: 2, radius: 4 },
      { name: 'Inn', x: 88, z: 42, height: 2, radius: 4 }
    ],
    paths: [{ from: 'Entry', to: 'Fork' }, { from: 'Tower', to: 'Fork', bend: 7 }, { from: 'Fork', to: 'Inn', bend: 11 }]
  }, materials)
  const trunks = field.group.children.filter(c => c instanceof THREE.Group).map(c => c.position)
  expect(trunks.length).toBeGreaterThan(65)
  for (const p of trunks) {
    if (p.z >= 42 && p.z <= 88) expect(Math.abs(p.x - 12)).toBeGreaterThanOrEqual(5)
    if (p.x >= 12 && p.x <= 88) expect(Math.abs(p.z - 42)).toBeGreaterThanOrEqual(5)
  }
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

describe('winding trails', () => {
  const trail = { from: 'West', to: 'East', width: 3 }
  const areas = [
    { name: 'West', x: 10, z: 32, radius: 5, height: 3 },
    { name: 'East', x: 60, z: 32, radius: 5, height: 11 }
  ]
  const options = { size: [80, 64], areas, paths: [trail], seed: 42 } satisfies TerrainOptions

  it('bends the paved surface and its ramp together without moving either landing', () => {
    const { sample } = terrainField({ ...options, paths: [{ ...trail, bend: 6 }] })
    expect(sample(35, 26).onPath).toBeGreaterThan(1)
    expect(sample(35, 26).h).toBeCloseTo(7)
    expect(sample(35, 32).onPath).toBeLessThan(0)
    expect(sample(15, 32).h).toBe(3)
    expect(sample(55, 32).h).toBe(11)
    expect(terrainField(options).sample(35, 32).onPath).toBeGreaterThan(1)
  })

  it('keeps automatic bends deterministic and avoids the outside of a narrow site', () => {
    const route = { ...options, winding: true }
    const bend = terrainField(route).segments[0].bend
    expect(Math.abs(bend)).toBeGreaterThan(4)
    expect(terrainField(route).segments[0].bend).toBe(bend)
    const coast = { ...route, areas: areas.map(a => ({ ...a, z: 6 })) }
    expect(terrainField(coast).segments[0].bend).toBeLessThan(0)
    expect(() => terrainField({ ...coast, paths: [{ ...trail, bend: 7 }] })).toThrow(/leaves the terrain/)
    expect(() => terrainField({ ...route, paths: [{ ...trail, bend: 10 }] })).toThrow(/path bend/)
  })

  it('preserves texture area on flat shoulders bordering steep rock', () => {
    const { group } = terrain({ ...options, relief: 0, rim: { width: 8, height: 9 } }, materials)
    const mesh = group.getObjectByName('Terrain rock')
    if (!(mesh instanceof THREE.Mesh)) throw Error('missing cliff')
    const geo: THREE.BufferGeometry = mesh.geometry
    const uv = geo.getAttribute('uv')
    const index = geo.getIndex()!
    let collapsed = 0
    for (let i = 0; i < index.count; i += 3) {
      const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
      const area = (uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a)) -
        (uv.getY(b) - uv.getY(a)) * (uv.getX(c) - uv.getX(a))
      if (Math.abs(area) < 1e-10) collapsed++
    }
    expect(collapsed).toBe(0)
  })
})

it('returns the rendered triangle height for scattered props even in partial edge cells', () => {
  const t = terrain({ size: [103, 85], relief: 3, base: 5, seed: 10, style: 'ridges', trees: 6 }, materials)
  const probes = [[5.5, 8.2], [50.45, 35.85], [102.28, 84.9], [101.99, 0.2]]
  for (const tree of t.group.children.filter(child => child instanceof THREE.Group)) {
    probes.push([tree.position.x, tree.position.z])
    expect(t.heightAt(tree.position.x, tree.position.z)).toBeCloseTo(tree.position.y + 0.1, 5)
  }
  for (const [x, z] of probes) {
    const ray = new THREE.Raycaster(new THREE.Vector3(x, 100, z), new THREE.Vector3(0, -1, 0))
    const hit = ray.intersectObject(t.group, true)[0]
    expect(hit.point.y).toBeCloseTo(t.heightAt(x, z), 4)
  }
})
