import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { keepUVs, lathe, rock, tube } from './model-geometry'
import { foliage, tree } from './model-nature'
import { grainUVs, libraryGeometry } from './library-glb'
import { mergeStatic, singleSided, toSceneAxes } from './build-passes'
import { MODEL_BUDGET } from '../ai/code-model'

function valid(geometry: THREE.BufferGeometry): void {
  for (const attribute of Object.values(geometry.attributes)) expect([...attribute.array].every(Number.isFinite)).toBe(true)
  const position = geometry.getAttribute('position')
  if (geometry.index !== null) expect(Math.max(...geometry.index.array)).toBeLessThan(position.count)
  const normal = geometry.getAttribute('normal')
  for (let i = 0; i < normal.count; i++) expect(new THREE.Vector3().fromBufferAttribute(normal, i).length()).toBeCloseTo(1, 3)
}

function faceNormal(geometry: THREE.BufferGeometry, face: number): THREE.Vector3 {
  const p = geometry.getAttribute('position'), indices = geometry.index!
  const [a, b, c] = [0, 1, 2].map((offset) => new THREE.Vector3().fromBufferAttribute(p, indices.getX(face * 3 + offset)))
  return b.sub(a).cross(c.sub(a)).normalize()
}

describe('modeling geometry', () => {
  it.each(['x', 'y', 'z'] as const)('maps grain along %s in metres without collapsing the end faces', (axis) => {
    const source = new THREE.BoxGeometry(0.1, 0.8, 0.2)
    const mapped = grainUVs(source, axis, 0.5)
    const positions = mapped.getAttribute('position'), normals = mapped.getAttribute('normal'), uv = mapped.getAttribute('uv')
    const component = ['x', 'y', 'z'].indexOf(axis)
    for (let i = 0; i < positions.count; i++) {
      if (Math.abs(normals.getComponent(i, component)) < 0.5) expect(uv.getY(i)).toBeCloseTo(positions.getComponent(i, component) / 0.5)
    }
    for (let i = 0; i < uv.count; i += 3) {
      const area = (uv.getX(i + 1) - uv.getX(i)) * (uv.getY(i + 2) - uv.getY(i)) -
        (uv.getY(i + 1) - uv.getY(i)) * (uv.getX(i + 2) - uv.getX(i))
      expect(Math.abs(area)).toBeGreaterThan(0)
    }
    expect(mapped.userData.keepUVs).toBe(true)
    expect(source.userData.keepUVs).toBeUndefined()
  })

  it('makes outward-facing tapered tubes with closed ends and useful directional UVs', () => {
    const geometry = tube({ points: [[0, 0, 0], [0, 2, 0]], radii: [0.4, 0.1], segments: 8, sides: 8 })
    valid(geometry)
    const p = geometry.getAttribute('position')
    const radial = new THREE.Vector3(p.getX(0), 0, p.getZ(0)).normalize()
    expect(faceNormal(geometry, 0).dot(radial)).toBeGreaterThan(0.8)
    expect(faceNormal(geometry, 8 * 8 * 2).y).toBeCloseTo(-1)
    expect(faceNormal(geometry, 8 * 8 * 2 + 8).y).toBeCloseTo(1)
    expect(geometry.getAttribute('uv').getY(8 * 9)).toBeCloseTo(2)
  })

  it('builds constant-width handles from a single radius with the same shape and mapping as a full profile', () => {
    const points = [[0, 0, 0], [0.4, 1, 0.2], [1, 2, -0.3]] as const
    const uniform = tube({ points, radii: [0.05] })
    const explicit = tube({ points, radii: [0.05, 0.05, 0.05] })
    for (const attribute of ['position', 'normal', 'uv']) {
      expect(uniform.getAttribute(attribute).array).toEqual(explicit.getAttribute(attribute).array)
    }
    expect(uniform.index!.array).toEqual(explicit.index!.array)
  })

  it('retains curved tube UVs through axis conversion and the library-material pass', () => {
    const geometry = tube({ points: [[0, 0, 0], [0.4, 1, 0.2], [1, 2, -0.3]], radii: [0.2, 0.12, 0.03] })
    const root = new THREE.Group().add(new THREE.Mesh(geometry))
    toSceneAxes(root, [])
    const mesh = root.children[0] as THREE.Mesh<THREE.BufferGeometry>
    const mapped = libraryGeometry(mesh.geometry, mesh.matrixWorld, 1)
    const source = mesh.geometry.getAttribute('uv'), result = mapped.getAttribute('uv')
    const original = new Set(Array.from({ length: source.count }, (_, i) => `${source.getX(i)},${source.getY(i)}`))
    expect(Array.from({ length: result.count }, (_, i) => original.has(`${result.getX(i)},${result.getY(i)}`)).every(Boolean)).toBe(true)
    valid(mapped)
    expect(mapped.getAttribute('tangent')).toBeDefined()
  })

  it('preserves explicit authored mapping while keeping box projection as the existing default', () => {
    const authored = new THREE.PlaneGeometry(2, 3)
    authored.getAttribute('uv').setXY(0, 0.123, 0.456)
    const preserved = libraryGeometry(keepUVs(authored), new THREE.Matrix4(), 1)
    expect(preserved.getAttribute('uv').getX(0)).toBeCloseTo(0.123)
    const box = new THREE.PlaneGeometry(2, 3)
    const projected = libraryGeometry(box, new THREE.Matrix4(), 1)
    expect(projected.getAttribute('uv').getX(0)).not.toBe(box.getAttribute('uv').getX(0))
    expect(() => keepUVs(new THREE.BufferGeometry())).toThrow('texture coordinates')
  })

  it('gives rocks repeatable shapes, exact dimensions and a grounded base', () => {
    const a = rock({ size: [2, 1, 3], seed: 42 }), b = rock({ size: [2, 1, 3], seed: 42 })
    expect(a.getAttribute('position').array).toEqual(b.getAttribute('position').array)
    expect(a.getAttribute('position').array).not.toEqual(rock({ seed: 43 }).getAttribute('position').array)
    expect(a.boundingBox!.getSize(new THREE.Vector3()).toArray()).toEqual([2, 1, 3])
    expect(a.boundingBox!.min.y).toBe(0)
    valid(a)
    const pebble = rock({ detail: 0, size: [0.5, 0.25, 0.5] })
    expect(pebble.getAttribute('position').count).toBe(60)
    expect(pebble.boundingBox!.getSize(new THREE.Vector3()).toArray()).toEqual([0.5, 0.25, 0.5])
    expect(pebble.boundingBox!.min.y).toBe(0)
    valid(pebble)
  })

  it('makes a lathed profile with the requested dimensions and preserves its mapping', () => {
    const geometry = lathe([[0.2, 0], [0.4, 0.2], [0.3, 1]])
    geometry.computeBoundingBox()
    expect(geometry.boundingBox!.getSize(new THREE.Vector3()).y).toBe(1)
    expect(geometry.boundingBox!.max.x).toBeCloseTo(0.4)
    expect(geometry.userData.keepUVs).toBe(true)
    valid(geometry)
  })

  it('closes a turned part with solid end faces and no collapsed triangles at the axis', () => {
    const g = lathe([[0, 0], [1, 0], [1, 2], [0, 2]], 12)
    const normals = Array.from({ length: g.index!.count / 3 }, (_, i) => faceNormal(g, i))
    expect(normals.every(n => n.lengthSq() > 0.99)).toBe(true)
    const shading = g.getAttribute('normal')
    expect(normals.filter(n => n.y === 1)).toHaveLength(12)
    expect(normals.filter(n => n.y === -1)).toHaveLength(12)
    for (const [i, vertex] of g.index!.array.entries()) {
      expect(shading.getY(vertex)).toBeCloseTo(normals[Math.floor(i / 3)].y)
    }
  })

  it('bounds curve sampling while preserving the span of a spring and the radius of a rim', () => {
    const points = Array.from({ length: 113 }, (_, i) => new THREE.Vector3(Math.cos(i), i / 16, Math.sin(i)).toArray())
    const spring = tube({ points, radii: [0.02], segments: 144, sides: 8 })
    expect(spring.index!.count / 3).toBe(128 * 8 * 2 + 16)
    spring.computeBoundingBox()
    expect(spring.boundingBox!.max.y).toBeCloseTo(7, 1)
    expect(spring.boundingBox!.min.y).toBeCloseTo(0, 1)
    const rim = lathe([[0.3, 0], [0.4, 1]], 128)
    expect(rim.index!.count / 3).toBe(96 * 2)
    rim.computeBoundingBox()
    expect(rim.boundingBox!.max.x).toBeCloseTo(0.4)
  })

  it('rejects excessive work and degenerate inputs before allocating geometry', () => {
    for (const sides of [0, -1, 8.5, NaN, Infinity]) expect(() => lathe([[1, 0], [1, 1]], sides)).toThrow('sides')
    expect(() => tube({ points: [[0, 0, 0], [0, 0, 0]], radii: [1, 1] })).toThrow('distinct')
    expect(() => tube({ points: [[0, 0, 0], [0, 1, 0], [1, 1, 0]], radii: [1, 0.5] })).toThrow('one radius')
    expect(() => tube({ points: [[0, 0, 0], [0, 1, 0]], radii: [] })).toThrow('one radius')
    expect(() => rock({ detail: 100 })).toThrow('detail')
    expect(() => foliage({ leaves: 100000 })).toThrow('leaves')
    expect(() => foliage({ leafLength: NaN })).toThrow('leafLength')
  })

  it('attaches the base of each leaf to the supplied twig path', () => {
    const geometry = foliage({ path: [[0, 0, 0], [0, 1, 0]], leaves: 12, seed: 3 })
    const position = geometry.getAttribute('position')
    for (let i = 0; i < 12; i++) {
      expect(position.getX(i * 4)).toBe(0)
      expect(position.getZ(i * 4)).toBe(0)
      expect(position.getY(i * 4)).toBeGreaterThan(0)
      expect(position.getY(i * 4)).toBeLessThan(1)
    }
  })
})

describe('the default tree after the production geometry passes', () => {
  it.each(['palm', 'conifer', 'bare', 'cactus'] as const)('builds a %s at its size, grounded and within budget', (kind) => {
    const root = tree({ kind, height: 6, width: 3, seed: 3, trunkMaterial: new THREE.MeshStandardMaterial(), leafMaterial: new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }) })
    const box = new THREE.Box3().setFromObject(root)
    expect(box.min.y).toBeCloseTo(0)
    expect(box.getSize(new THREE.Vector3()).y).toBeCloseTo(6)
    expect(Math.max(box.max.x - box.min.x, box.max.z - box.min.z)).toBeCloseTo(3)
    singleSided(root)
    let triangles = 0
    root.traverse((node) => {
      if (node instanceof THREE.Mesh) { valid(node.geometry); triangles += (node.geometry.index?.count ?? node.geometry.getAttribute('position').count) / 3 }
    })
    expect(triangles).toBeLessThanOrEqual(MODEL_BUDGET.triangles)
  })

  it('names the kinds when given another', () => {
    expect(() => tree({ kind: 'willow' as never, trunkMaterial: new THREE.MeshStandardMaterial(), leafMaterial: new THREE.MeshStandardMaterial() })).toThrow('palm')
  })

  it.each([1, 7, 42])('stays within budget with two merged materials, a grounded base and predictable size (seed %s)', (seed) => {
    const trunkMaterial = new THREE.MeshStandardMaterial()
    const leafMaterial = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })
    const root = tree({ height: 5, width: 3.4, seed, trunkMaterial, leafMaterial })
    const before = new THREE.Box3().setFromObject(root)
    expect(before.min.y).toBeCloseTo(0)
    expect(before.getSize(new THREE.Vector3()).y).toBeCloseTo(5)
    expect(Math.max(before.max.x - before.min.x, before.max.z - before.min.z)).toBeCloseTo(3.4)
    toSceneAxes(root, [])
    singleSided(root)
    mergeStatic(root, [])
    let triangles = 0, meshes = 0
    root.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return
      meshes++
      valid(node.geometry)
      triangles += (node.geometry.index?.count ?? node.geometry.getAttribute('position').count) / 3
    })
    expect(triangles).toBeLessThanOrEqual(MODEL_BUDGET.triangles)
    expect(meshes).toBe(2)
  })

  it('honors explicit foliage above the default triangle recommendation', () => {
    const root = tree({ branches: 16, leaves: 1500, trunkMaterial: new THREE.MeshStandardMaterial(), leafMaterial: new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }) })
    expect(root.children.length).toBeGreaterThan(16)
  })

  it.each([3, 12, 16])('budgets default foliage when branch count changes to %s', (branches) => {
    const root = tree({ branches, trunkMaterial: new THREE.MeshStandardMaterial(), leafMaterial: new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }) })
    singleSided(root)
    let triangles = 0
    root.traverse((node) => {
      if (node instanceof THREE.Mesh) triangles += (node.geometry.index?.count ?? node.geometry.getAttribute('position').count) / 3
    })
    expect(triangles).toBeLessThanOrEqual(MODEL_BUDGET.triangles)
  })
})
