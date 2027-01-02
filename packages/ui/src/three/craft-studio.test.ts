import * as T from 'three'
import { it, expect, vi } from 'vitest'
import { sculptGeometry } from './craft-sculpt'
import { craft, prepareCraft } from './craft'
import { pile } from './craft-detail'
import { geometryAudit } from './geometry-audit'
import { reliefMaps } from './craft-paint'
import { grainUVs } from './library-glb'

function collapsed(g: T.BufferGeometry) {
  const uv = g.getAttribute('uv'),
    index = g.getIndex()!
  let zero = 0
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i),
      b = index.getX(i + 1),
      c = index.getX(i + 2)
    if (
      Math.abs(
        (uv.getX(b) - uv.getX(a)) * (uv.getY(c) - uv.getY(a)) - (uv.getX(c) - uv.getX(a)) * (uv.getY(b) - uv.getY(a))
      ) < 1e-12
    )
      zero++
  }
  return zero
}

it('gives end caps and tapered tufts a two-dimensional footprint', () => {
  const geometry = pile(
    [
      [0, 0, 0, 0.1],
      [0, 0.01, 0.05, 0.12],
      [0, 0.11, 0.5, 0.06]
    ],
    0.02
  )
  expect(collapsed(geometry)).toBe(0)
  const uv = geometry.getAttribute('uv')
  expect(uv.getY(4 * 25)).toBeLessThan(0.2)
  expect(uv.getY(8 * 25)).toBe(1)
})

it('joins the surface, preserves outward winding and smooths across projection boundaries', () => {
  const parts: Parameters<typeof sculptGeometry>[0] = [
    [0, 0, 0, 1, 1, 1],
    [0.75, 0, 0, 0.65, 0.7, 0.7]
  ]
  const g = sculptGeometry(parts, 0.1, 20)
  expect(collapsed(g)).toBe(0)
  const high = sculptGeometry(parts, 0.1, 20, true)
  expect(high.index!.count).toBe(g.index!.count * 4)
  expect(collapsed(high)).toBe(0)
  const p = high.getAttribute('position'),
    n = high.getAttribute('normal')
  let min = 1
  for (let i = 0; i < p.count; i++)
    min = Math.min(min, new T.Vector3().fromBufferAttribute(n, i).dot(new T.Vector3().fromBufferAttribute(p, i)))
  expect(min).toBeGreaterThan(0.3)
})
it('opens a through hole without leaving the subtracted solid', () => {
  const g = sculptGeometry(
    [
      [0, 0, 0, 1, 1, 0.5, 0.14],
      [0, 0, 0, 0.4, 0.4, 1, 0.07, 'cut']
    ],
    0.025,
    28
  )
  const mesh = new T.Mesh(g)
  expect(new T.Raycaster(new T.Vector3(0, 0, 2), new T.Vector3(0, 0, -1)).intersectObject(mesh)).toHaveLength(0)
  expect(
    new T.Raycaster(new T.Vector3(0.7, 0, 2), new T.Vector3(0, 0, -1)).intersectObject(mesh).length
  ).toBeGreaterThan(0)
  expect(() => sculptGeometry([[0, 0, 0, 1, 1, 1]], 0.2, 500)).toThrow(/detail/)
})

it('anchors a curved skeleton at rest and weights against the closest segment', () => {
  const root = new T.Group(),
    clips: T.AnimationClip[] = []
  const { group, oval, spine, loop } = craft(root, clips)
  const tail = group(root)
  oval(tail, 0xffffff, [1, 0, 1], 0.04)
  const sway = spine(
    tail,
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1]
    ],
    20,
    'x',
    1
  )
  loop('Bend', 2, sway)
  const mesh = root.children.find((o): o is T.SkinnedMesh => o instanceof T.SkinnedMesh)!
  const weights = mesh.geometry.getAttribute('skinWeight'),
    indices = mesh.geometry.getAttribute('skinIndex')
  for (let i = 0; i < indices.count; i++) {
    expect(weights.getX(i) + weights.getY(i)).toBeCloseTo(1)
    expect(indices.getY(i)).toBe(2)
  }
  expect(prepareCraft(root, clips)).toBeInstanceOf(T.Scene)
  expect(clips[0].tracks).toHaveLength(3)
})
it('keeps feet level while solving reachable steps and clamps impossible reaches', () => {
  const root = new T.Group()
  const leg = craft(root, []).limb(root, [0, 1, 0], [0, 0.5, 0.4], [0, 0, 0])
  leg.solve([0.25, 0.1, 0.1])
  const foot = () => leg.foot.getWorldPosition(new T.Vector3())
  expect(foot().distanceTo(new T.Vector3(0.25, 0.1, 0.1))).toBeLessThan(1e-6)
  expect(leg.foot.getWorldQuaternion(new T.Quaternion()).angleTo(new T.Quaternion())).toBeCloseTo(0)
  leg.solve([0, -10, 0])
  expect(foot().y).toBeCloseTo(1 - 2 * Math.hypot(0.5, 0.4))
})

it('keeps distinct paint colors when a script reuses a Color object', () => {
  const { mat } = craft(new T.Group(), [])
  const tint = new T.Color(0xcc3311)
  const red = mat(tint)
  expect(mat(tint.clone())).toBe(red)
  tint.set(0x2277aa)
  expect(mat(tint).color.equals(tint)).toBe(true)
  expect(red.color.getHex()).toBe(0xcc3311)
})

it('keeps stone and timber at metre scale with different cuts on neighbouring parts', () => {
  vi.stubGlobal('OffscreenCanvas', class {
    get canvas() { return this }
    getContext() { return this }
    createImageData(w: number, h: number) { return { data: new Uint8ClampedArray(w * h * 4) } }
    putImageData() {}
  })
  try {
    const root = new T.Group()
    const kit = craft(root, [])
    const stone = kit.mat('#887766', 'stone', new T.Color(0x998877))
    const flecked = kit.mat('#887766', 'stone', new T.Color(0xffeecc))
    expect(flecked.map).not.toBe(stone.map)
    expect(flecked.normalMap).toBe(stone.normalMap)
    const block = (x: number) => kit.box(root, stone, [x, 1, 0], [0.5, 0.4, 0.3])
    expect(block(0).geometry.getAttribute('uv').getX(0)).not.toBe(block(0.5).geometry.getAttribute('uv').getX(0))
    const oak = kit.mat('#8e5028', 'wood')
    for (const size of [1, 6]) for (const bevel of [0, 0.012, 0.07]) {
      const beam = kit.box(root, oak, [0, 1, 0], [size, 0.2, 0.2], bevel)
      const p = beam.geometry.getAttribute('position'), uv = beam.geometry.getAttribute('uv')
      let longEdges = 0
      for (let i = 1; i < p.count; i++) {
        const dx = Math.abs(p.getX(i) - p.getX(i - 1))
        if (dx < size / 2 || p.getY(i) !== p.getY(i - 1) || p.getZ(i) !== p.getZ(i - 1)) continue
        expect(uv.getX(i)).toBeCloseTo(uv.getX(i - 1))
        expect(Math.abs(uv.getY(i) - uv.getY(i - 1)) / dx).toBeCloseTo(1, 2)
        longEdges++
      }
      expect(longEdges).toBeGreaterThan(2)
    }
    const make = (x: number) => kit.mesh(root, oak, grainUVs(new T.BoxGeometry(0.15, 0.6, 0.04), 'y'), [x, 0, 0])
    const board = make(0), neighbour = make(0.18)
    const uv = (part: T.Mesh) => part.geometry.getAttribute('uv').getX(0)
    expect(uv(board)).not.toEqual(uv(neighbour))
    expect(uv(neighbour)).toEqual(uv(make(0.18)))
    expect(board.material).toBe(neighbour.material)
    const cut = uv(neighbour)
    kit.mesh(root, oak, neighbour.geometry, [2, 0, 0])
    expect(uv(neighbour)).toBe(cut)

    oak.map = new T.Texture()
    const artwork = kit.box(root, oak, [0.5, 0, 0], [2, 0.4, 0.3], 0)
    expect(artwork.geometry.getAttribute('uv').array).toEqual(new T.BoxGeometry().getAttribute('uv').array)
  } finally {
    vi.unstubAllGlobals()
  }
})

function stubCanvas() {
  class Canvas {
    constructor(readonly width: number, readonly height: number) {}
    get canvas() {
      return this
    }
    pixels: Uint8ClampedArray = new Uint8ClampedArray(0)
    getContext() {
      return this
    }
    createImageData(w: number, h: number) {
      return { data: new Uint8ClampedArray(w * h * 4) }
    }
    putImageData(image: { data: Uint8ClampedArray }) {
      this.pixels = image.data
    }
    getImageData() {
      return this.createImageData(256, 256)
    }
    fillRect() {}
    scale() {}
    translate() {}
    beginPath() {}
    moveTo() {}
    quadraticCurveTo() {}
    stroke() {}
  }
  vi.stubGlobal('OffscreenCanvas', Canvas)
}

it('keeps packed surface detail for close repeats and only the patterned color for distant finishes', () => {
  stubCanvas()
  try {
    const oak = { kind: 'wood', color: '#996644', accent: '#884422' } as const
    const close = craft(new T.Group(), [], 'repeat').mat(oak)
    const far = craft(new T.Group(), [], 'compact').mat(oak)
    expect(close.map!.image.width).toBe(256)
    expect(far.map!.image.width).toBe(128)
    expect(close.normalMap!.image.width).toBe(256)
    expect(close.roughnessMap!.image.width).toBe(256)
    expect(close.roughnessMap).toBe(close.metalnessMap)
    expect(close.roughnessMap).toBe(close.aoMap)
    expect([far.normalMap, far.roughnessMap, far.metalnessMap, far.aoMap]).toEqual([null, null, null, null])
    expect(far.metalness).toBe(close.metalness)
    const pixels: Uint8ClampedArray = close.roughnessMap!.image.pixels
    const green = pixels.filter((_, i) => i % 4 === 1)
    const mean = green.reduce((sum, value) => sum + value, 0) / green.length
    expect(far.roughness).toBeCloseTo(close.roughness * mean / 255, 2)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('wraps relief at the UV seam and slopes normals away from raised texels', () => {
  stubCanvas()
  try {
    const { relief } = craft(new T.Group(), [])
    const map = relief((u, v) => Math.sin(2 * Math.PI * u) - Math.sin(2 * Math.PI * v), 32)
    const normal: Uint8ClampedArray = map.image.pixels
    expect(map.flipY).toBe(false)
    expect(normal[0]).toBeLessThan(128)
    expect(normal[1]).toBeGreaterThan(128)
    expect(normal[0]).toBe(normal[31 * 4])
    expect(() => relief(() => NaN)).toThrow(/height/)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('makes the oxide pigment rougher and less metallic than exposed metal in the same packed map', () => {
  stubCanvas()
  try {
    const kit = craft(new T.Group(), [])
    const aged = kit.mat('#ff0000', 'patina', '#00ff00')
    const color: Uint8ClampedArray = aged.map!.image.pixels
    const packed: Uint8ClampedArray = aged.roughnessMap!.image.pixels
    const metal = color.findIndex((r, i) => i % 4 === 0 && r > 220 && color[i + 1] < 25)
    const oxide = color.findIndex((g, i) => i % 4 === 1 && g > 165 && color[i - 1] < 90) - 1
    expect(metal).toBeGreaterThanOrEqual(0)
    expect(oxide).toBeGreaterThanOrEqual(0)
    expect(packed[metal + 2]).toBeGreaterThan(230)
    expect(packed[oxide + 2]).toBeLessThan(40)
    expect(packed[oxide + 1]).toBeGreaterThan(packed[metal + 1])
    expect(aged.metalnessMap).toBe(aged.roughnessMap)
    expect(kit.mat('#d68425', 'patina', '#256941').metalnessMap).toBe(aged.metalnessMap)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('fits a seventeenth texture without losing custom maps, normals or patina', () => {
  stubCanvas()
  try {
    const root = new T.Group(), kit = craft(root, [])
    const oak = kit.mat('#a6714c', 'wood'), cedar = kit.mat('#cc9876', 'wood')
    const patina = kit.mat('#772200', 'patina'), stone = kit.mat('#999999', 'stone')
    const orm = new T.Texture()
    const manual = new T.MeshStandardMaterial({ aoMap: orm, metalnessMap: orm, roughnessMap: orm })
    const panels = Array.from({ length: 9 }, () => new T.MeshStandardMaterial({ map: new T.Texture() }))
    for (const mat of [stone, patina, manual, oak, cedar, ...panels]) kit.mesh(root, mat, new T.BoxGeometry())
    const normal = oak.normalMap, roughness = oak.roughness
    prepareCraft(root, [])
    expect(oak.roughnessMap).toBeInstanceOf(T.Texture)
    manual.map = new T.Texture()
    prepareCraft(root, [], 'high')
    expect(oak.roughnessMap).toBeInstanceOf(T.Texture)
    prepareCraft(root, [])
    expect([oak.roughnessMap, cedar.aoMap, cedar.metalnessMap]).toEqual([null, null, null])
    expect(cedar.roughness).toBeCloseTo(roughness * 218 / 255, 2)
    expect(oak.normalMap).toBe(normal)
    expect(manual.roughnessMap).toBe(orm)
    expect(patina.metalnessMap).toBeInstanceOf(T.Texture)
    expect(stone.roughnessMap).toBe(patina.metalnessMap)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('packs local occlusion and roughness, and shares the painted veins across blades', () => {
  stubCanvas()
  try {
    const h = new Float32Array(32 * 32)
    h[0] = -0.8
    const maps = reliefMaps(h, 32)
    expect(maps.aoMap).toBe(maps.roughnessMap)
    expect(maps.metalnessMap).toBe(maps.aoMap)
    const pixels: Uint8ClampedArray = maps.aoMap.image.pixels
    expect(pixels[0]).toBeLessThan(pixels[4])
    expect(pixels[1]).not.toBe(pixels[5])
    expect(pixels[2]).toBe(255)
    const root = new T.Group(),
      kit = craft(root, [])
    const brass = kit.mat('#a27142', 'brass')
    const steel = kit.mat('#8c98a3', 'steel')
    expect(steel.roughness).not.toBe(brass.roughness)
    expect(steel.metalness).not.toBe(brass.metalness)
    expect(steel.color.equals(brass.color)).toBe(false)
    expect(steel.map).toBe(brass.map)
    expect(steel.normalMap).toBe(brass.normalMap)
    expect(steel.roughnessMap).toBe(brass.roughnessMap)
    expect(kit.mat('#839184', 'patina').normalMap).toBe(kit.mat('#cac4b0', 'stone').normalMap)
    const worn = kit.mat('#8c98a3', 'steel', '#792400')
    const rubbed = kit.mat('#a27142', 'brass', '#ca6800')
    expect(worn.map).not.toBe(rubbed.map)
    expect(worn.normalMap).toBe(rubbed.normalMap)
    expect(worn.normalMap).not.toBe(steel.normalMap)
    const oak = kit.mat('#ab5624', 'wood', '#fec081')
    const cedar = kit.mat('#832208', 'wood', '#d65b44')
    expect(cedar.map).not.toBe(oak.map)
    expect(cedar.normalMap).toBe(oak.normalMap)
    expect(cedar.roughnessMap).toBe(oak.roughnessMap)
    expect(cedar.normalMap).not.toBe(brass.normalMap)
    const hardware = new T.Group()
    kit.box(hardware, steel, [0, 0, 0], [0.222, 0.0025, 0.003], 0.001)
    kit.patch(hardware, brass, (u, v) => [u, 0.01 * v, 0.1 * u * u])
    const scanned = new T.MeshStandardMaterial({ map: new T.Texture() })
    scanned.userData.library = 'white-oak'
    const rail = kit.patch(hardware, scanned, (u, v) => [u, 0.01 * v, 0])
    const grain = rail.geometry.getAttribute('uv')
    expect(Math.max(...Array.from({ length: grain.count }, (_, i) => grain.getX(i)))).toBeCloseTo(2)
    const hoop = kit.ring(hardware, brass, [0, 0, 0], 0.5, 0.01)
    const pole = kit.rod(hardware, brass, [0, 0, 0], [0, 3, 0], 0.01)
    const turned = kit.turn(hardware, brass, [0, 0, 0], [[0.05, 0], [0.05, 0.5]])
    expect(geometryAudit(hardware, [])).toEqual([])
    expect(hoop.geometry.getAttribute('uv').getX(40)).toBeCloseTo(50)
    expect(pole.geometry.getAttribute('uv').getY(0)).toBeCloseTo(3 / (Math.PI * 0.02))
    const latheUV = turned.geometry.getAttribute('uv')
    expect(latheUV.getX(latheUV.count - 1)).toBeCloseTo(1)
    const custom = new T.MeshStandardMaterial({ map: new T.Texture() })
    const plain = kit.ring(root, custom, [0, 0, 0], 0.5, 0.01)
    expect(plain.geometry.getAttribute('uv').getX(40)).toBe(1)
    const blade = () => kit.blade(root, 0x118844, [0, 0, 0], [0, 0, 1], 0.35, 0.1, 0xffff88, 6)
    const bare = kit.blade(root, 0x118844, [0, 0, 0], [0, 0, 1], 0.35, 0.1, null, 6)
    expect(bare.children).toHaveLength(0)
    expect(bare.material).toBe(kit.mat(0x118844))
    const leaf = blade()
    expect(leaf.material).toBe(blade().material)
    expect(leaf.material).toMatchObject({ normalMap: expect.any(T.Texture), aoMap: expect.any(T.Texture) })
    const tinted = (ribs: number) => kit.blade(root, 0x336655, [0, 0, 0], [0, 0, 1], 0.35, 0.1, 0xaabbcc, ribs).material
    const green = tinted(6), other = tinted(4)
    if (!(green instanceof T.MeshStandardMaterial && other instanceof T.MeshStandardMaterial &&
      leaf.material instanceof T.MeshStandardMaterial)) throw Error('Expected leaf materials')
    expect(green.map).not.toBe(leaf.material.map)
    expect(green.normalMap).toBe(leaf.material.normalMap)
    expect(green.roughnessMap).toBe(leaf.material.roughnessMap)
    expect(other.normalMap).not.toBe(green.normalMap)
    expect(leaf.children).toHaveLength(0)
    const narrow = kit.blade(root, 0x118844, [0, 0, 0], [0, 0, 1], 0.02, 0.1, 0xffff88, 6)
    expect(narrow.geometry.index!.count).toBeLessThan(leaf.geometry.index!.count)
    expect(narrow.material).toBe(leaf.material)
    expect(craft(root, [], 'high').blade(root, 0x118844, [0, 0, 0], [0, 0, 1], 0.35, 0.1, 0xffff88, 6).children).toHaveLength(1)
    expect(kit.blade(root, 0x118844, [0, 0, 0], [0, 0, 1], 0.35, 0.1, brass, 6).children).toHaveLength(1)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('tiles long pipe runs without changing the original geometry or custom artwork', () => {
  const root = new T.Group()
  const kit = craft(root, [])
  const map = new T.Texture()
  map.wrapS = map.wrapT = T.RepeatWrapping
  const pipe = new T.TubeGeometry(new T.LineCurve3(new T.Vector3(), new T.Vector3(2, 0, 0)), 12, 0.004)
  kit.mesh(root, new T.MeshStandardMaterial({ map }), pipe)
  expect(geometryAudit(root, [])).toEqual([])
  const uv = pipe.getAttribute('uv')
  expect(uv.getX(uv.count - 1)).toBe(1)
  uv.setXY(0, 0.25, 0.5)
  const painted = kit.mesh(root, new T.MeshStandardMaterial({ map }), pipe)
  expect(painted.geometry.getAttribute('uv').getX(0)).toBe(0.25)
  uv.setXY(0, 0, 0)
  pipe.userData.keepUVs = true
  const kept = kit.mesh(root, new T.MeshStandardMaterial({ map }), pipe)
  expect(kept.geometry.getAttribute('uv').getX(uv.count - 1)).toBe(1)
})
