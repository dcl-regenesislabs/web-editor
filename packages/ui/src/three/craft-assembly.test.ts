import * as T from 'three'
import { expect, it } from 'vitest'
import { craft, prepareCraft } from './craft'
import { mergeStatic, singleSided, toSceneAxes } from './build-passes'

it.each([0.35, 1, 3])('combines architectural, organic and moving parts at scale %s', (scale) => {
  const root = new T.Group(),
    clips: T.AnimationClip[] = []
  const c = craft(root, clips)
  const at = [0, 0, 0] as const
  const stone = c.mat(0x764933),
    trim = c.mat(0xe9c991),
    light = c.mat(0xffe7a1, 'glow')
  const frame = c.group(root)
  frame.scale.setScalar(scale)
  c.masonry(frame, [stone, trim], [0, 2, 0], 4, 4, 0.18, 6, 6)
  c.casement(frame, trim, light, [0, 2, -0.16], 1.5, 1.9)
  c.gable(frame, stone, trim, [0, 4, 0], 4.4, 1.4, 3)
  c.balcony(frame, stone, trim, [0, 1, -0.1], 3, 1.1)
  c.stairs(frame, stone, trim, [0, 0, -3.2], 1.5, 1, 2, 6)
  c.chain(frame, trim, [-1, 4, -0.3], [1, 4, -0.3])
  const wheel = c.gear(frame, trim, stone, [0, 4.2, -0.32], 0.4)
  c.bough(frame, stone, trim, [2, 0, 0], [3, 3, 1], 0.13, 4)
  c.bloom(frame, trim, stone, light, at, 0.4, 0.15)
  c.loop('Drive', 2, (t) => {
    wheel.rotation.z = t
  })
  expect(clips[0].tracks.length).toBeGreaterThan(0)
  toSceneAxes(root, clips)
  const output = prepareCraft(root, clips)
  let meshes = 0
  output.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    meshes++
    for (const attribute of ['position', 'normal', 'uv']) {
      const a = o.geometry.getAttribute(attribute)
      expect(a.count).toBeGreaterThan(0)
      expect(a.array.every(Number.isFinite)).toBe(true)
    }
  })
  expect(meshes).toBeGreaterThan(0)
  expect(new T.Box3().setFromObject(output).max.y).toBeGreaterThan(5 * scale)
})

it('keeps the doorway clear on both faces of an offset interior wall', () => {
  const root = new T.Group(),
    c = craft(root, [])
  const wall = c.portal(root, 0x332211, 0xffcc55, [0, 0, 0], 6, 3, 0.28, 1.6, 2.25, 0.8)
  root.updateMatrixWorld(true)
  for (const side of [-1, 1]) {
    function hits(x: number, y: number) {
      const ray = new T.Raycaster(new T.Vector3(x, y, side * 2), new T.Vector3(0, 0, -side))
      return ray.intersectObject(wall, true).length
    }
    for (const x of [0.05, 0.8, 1.55]) for (const y of [0.05, 1.5, 2.22]) expect(hits(x, y)).toBe(0)
    expect(hits(-0.4, 1)).toBeGreaterThan(0)
    expect(hits(0.8, 2.5)).toBeGreaterThan(0)
  }
  expect(() => c.portal(root, 0, 1, [0, 0, 0], 3, 2, 0.15, 4, 1.8)).toThrow('offset')
})

it('validates repeated geometry before allocating it', () => {
  const g = new T.Group(),
    c = craft(g, [])
  expect(() => c.masonry(g, [1], [0, 0, 0], 5, 2, 0.2, 2, Infinity)).toThrow('courses')
  expect(() => c.gear(g, 1, 2, [0, 0, 0], 1, 1e9)).toThrow('teeth')
  expect(() => c.bough(g, 1, 2, [0, 0, 0], [0, 0, 0], 0.1)).toThrow('endpoints')
  expect(() => c.stairs(g, 1, 2, [0, 0, 0], 1, 2, 3, 0)).toThrow('steps')
  expect(g.children).toHaveLength(0)
})

it('joins beveled courses along the requested axis with relative lengths and different finishes', () => {
  const root = new T.Group()
  const { shaft } = craft(root, [])
  const frame = shaft(
    root,
    [2, 1, 0],
    [-2, 1, 0],
    [
      [0x996600, 1, 0.3],
      [0xbbbbbb, 3, 0.25, 0.1]
    ]
  )
  expect(frame.children).toHaveLength(2)
  expect(frame.children[1].getWorldPosition(new T.Vector3()).x).toBeCloseTo(1)
  const box = new T.Box3().setFromObject(frame)
  expect(box.min.x).toBeCloseTo(-2)
  expect(box.max.x).toBeCloseTo(2)
  expect(box.max.y).toBeCloseTo(1.3)
  expect(() => shaft(root, [0, 0, 0], [1, 0, 0], [[0, 0, 1]])).toThrow(/weight/)
})

it('makes a continuous paneled wall with actual glazed apertures and shared finishes', () => {
  const root = new T.Group(), c = craft(root, [])
  const wall = c.mat(0xb15941), trim = c.mat(0x432213), pane = c.mat(0xffeeb2, 'glow')
  const run = c.wallBay(root, wall, trim, pane, [0, 0, 0], 9, 4, 3)
  run.updateMatrixWorld(true)
  for (const x of [-3, 0, 3]) {
    const ray = new T.Raycaster(new T.Vector3(x + 0.1, 2, -2), new T.Vector3(0, 0, 1))
    const materials = ray.intersectObject(run, true).map(hit => (hit.object as T.Mesh).material)
    expect(materials).toContain(pane)
    expect(materials).not.toContain(wall)
  }
  expect(new T.Box3().setFromObject(run).min.y).toBeCloseTo(0)
  expect(() => c.wallBay(root, wall, trim, null, [0, 0, 0], 9, 4, 0)).toThrow()
  const solid = c.wallBay(root, wall, trim, null, [0, 0, 0], 9, 4, 3)
  solid.updateMatrixWorld(true)
  expect(new T.Raycaster(new T.Vector3(0, 2, -2), new T.Vector3(0, 0, 1)).intersectObject(solid, true)).not.toHaveLength(0)
})

it.each(['books', 'cases', 'vessels'] as const)('packs %s on the shelves and batches the dressed set by finish', (style) => {
  const root = new T.Group()
  const c = craft(root, [])
  const colors = [0xaa6633, 0x335566]
  const unit = c.shelf(root, 0x555555, 0xccaa88, colors, [0, 0, 0], 3, 1.8, 0.4, 3, style, 123)
  const stock = unit.children.filter(child => child instanceof T.Group)
  expect(stock.length).toBeGreaterThan(12)
  const boards = unit.children.filter(child => child instanceof T.Mesh).map(child => new T.Box3().setFromObject(child))
  for (const child of stock) {
    const item = new T.Box3().setFromObject(child)
    expect(boards.some(b => Math.abs(b.max.y - item.min.y) < 1e-5)).toBe(true)
    expect(Math.max(Math.abs(item.min.z), item.max.z)).toBeLessThan(0.2)
    expect(Math.max(Math.abs(item.min.x), item.max.x)).toBeLessThan(1.5)
    expect(item.max.y).toBeLessThan(1.8)
  }
  let meshes = 0
  const output = prepareCraft(root, [])
  mergeStatic(output, [])
  output.traverse(node => {
    if (!(node instanceof T.Mesh)) return
    meshes++
    expect(node.geometry.getAttribute('uv').array.every(Number.isFinite)).toBe(true)
  })
  expect(meshes).toBeGreaterThan(0)
  expect(meshes).toBeLessThanOrEqual(4)
})

it.each(['globe', 'shade', 'lantern'] as const)('keeps %s pendants outside the camera aisle', style => {
  const root = new T.Group(), c = craft(root, [])
  const row = c.pendants(root, 0x112233, c.mat(0xffbb44, 'glow'), [2, 3.5, 0], 12, 3, 0.88, style, 3)
  expect(row.children).toHaveLength(6)
  root.updateMatrixWorld(true)
  const bounds = new T.Box3().setFromObject(row)
  expect(bounds.max.y).toBeCloseTo(3.5)
  expect(bounds.min.y).toBeCloseTo(2.62)
  for (const fixture of row.children) {
    const box = new T.Box3().setFromObject(fixture)
    expect(box.max.x < 0.5 || box.min.x > 3.5).toBe(true)
    expect(box.min.x).toBeGreaterThan(-4)
    expect(box.max.x).toBeLessThan(8)
  }
  const output = prepareCraft(root, [])
  const ray = new T.Raycaster(new T.Vector3(2, 2.9, -3), new T.Vector3(0, 0, 1))
  expect(ray.intersectObject(output, true)).toHaveLength(0)
})

it('rejects overlapping pendants before building the first fixture', () => {
  const g = new T.Group(), c = craft(g, [])
  expect(() => c.pendants(g, 1, 2, [0, 3, 0], 3, 8)).toThrow('width')
  expect(() => c.pendants(g, 1, 2, [0, 3, 0], 12, 12)).toThrow('pairs')
  expect(g.children).toHaveLength(0)
})

it('adds backs to ordinary foliage without duplicating the two faces of each frond leaflet', () => {
  const root = new T.Group()
  const leaf = new T.MeshStandardMaterial({ side: T.DoubleSide })
  const c = craft(root, [])
  c.frond(root, leaf, 0x553322, [0, 0, 0], [1, 1, 0], 0.25, 8)
  const card = c.mesh(root, leaf, new T.PlaneGeometry())
  toSceneAxes(root, [])
  singleSided(root)
  expect(card.children).toHaveLength(1)
  expect(leaf.side).toBe(T.FrontSide)
  let faces = 0
  root.traverse(node => {
    if (node instanceof T.Mesh && node.material === leaf) faces += node.geometry.index.count / 3
  })
  expect(faces).toBe(16 * 48 + 4)
})

it('keeps a twelve-bough crown detailed enough for a curved, two-sided leaf without exhausting a model', () => {
  const root = new T.Group()
  const c = craft(root, [])
  const leaf = c.mat(0x558840)
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6
    c.bough(root, 0x623322, leaf, [0, 0, 0], [Math.cos(a) * 7, 3, Math.sin(a) * 7], 0.3, 7, i)
  }
  let count = 0
  let triangles = 0
  root.traverse(node => {
    if (!(node instanceof T.Mesh)) return
    const geometry = node.geometry
    triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3
    if (node.material !== leaf) return
    count++
    if (count > 1) return
    const uv = geometry.getAttribute('uv')
    expect(new Set(Array.from({ length: uv.count }, (_, i) => uv.getX(i)))).toEqual(new Set([0, 0.5, 1]))
    const normal = geometry.getAttribute('normal')
    expect(new T.Vector3().fromBufferAttribute(normal, 4).dot(new T.Vector3().fromBufferAttribute(normal, 4 + normal.count / 2))).toBeCloseTo(-1)
  })
  expect(count).toBe(12 * 7 * 7)
  expect(triangles).toBeLessThan(60000)
})
