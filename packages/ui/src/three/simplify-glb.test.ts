// @vitest-environment happy-dom
import type { GLTF } from '@dcl/gltf-validator-ts'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeStatic, singleSided } from './build-passes'
import { encodeGlb } from './encode-glb'
import { simplifyGeneratedGlb } from './simplify-glb'

async function model(configure?: (root: THREE.Group, surface: THREE.Mesh<THREE.PlaneGeometry>) => void) {
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 24, 24), new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.15 }))
  surface.name = 'Dial'
  const collider = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 5, 5))
  collider.name = 'Collision_surface'
  const proxy = new THREE.Group().add(collider)
  proxy.name = 'Dial_collider'
  const root = new THREE.Group().add(surface, proxy)
  configure?.(root, surface)
  const clip = new THREE.AnimationClip('Wind', 1, [new THREE.VectorKeyframeTrack('Dial.position', [0, 1], [0, 0, 0, 1, 0, 0])])
  const glb = await new GLTFExporter().parseAsync(root, { binary: true, animations: [clip] })
  return new Uint8Array(glb as ArrayBuffer)
}

function chunks(bytes: Uint8Array) {
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(12, true)
  const json: GLTF = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + length)))
  return { json, bin: bytes.subarray(28 + length) }
}

describe('a derived game model', () => {
  it('preserves narrow double-sided strips after static batching', async () => {
    const source = await model(root => {
      const metal = new THREE.MeshStandardMaterial({ name: 'Wire', side: THREE.DoubleSide })
      for (let i = 0; i < 24; i++) {
        const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 3), metal)
        strip.position.x = i * 0.5
        root.add(strip)
      }
      singleSided(root)
      mergeStatic(root, [])
    })
    const result = await simplifyGeneratedGlb(source, 'compact')
    const { scene } = await new GLTFLoader().parseAsync(result.bytes.slice().buffer, '')
    let triangles = 0
    scene.traverse(node => {
      if (node instanceof THREE.Mesh && node.material.name === 'Wire') triangles += node.geometry.index.count / 3
    })
    expect(triangles).toBe(24 * 2 * 2)
    expect(result.triangles).toBeLessThan(result.originalTriangles)
  })

  it('trims standard craft meshes without flattening a shallow peak or changing collision geometry', async () => {
    const source = await model((_, { geometry }) => {
      const p = geometry.attributes.position
      for (let i = 0; i < p.count; i++) p.setZ(i, 0.01 * (1 - (p.getX(i) ** 2 + 3 * p.getY(i) ** 2)))
    })
    const result = await simplifyGeneratedGlb(source, 'craft')
    const loaded = await new GLTFLoader().parseAsync(result.bytes.slice().buffer, '')
    const dial = loaded.scene.getObjectByName('Dial') as THREE.Mesh
    expect(result.triangles).toBeLessThan(result.originalTriangles)
    expect(result.maxError).toBeLessThanOrEqual(0.001)
    expect(new THREE.Box3().setFromObject(dial, true).max.z).toBe(Math.fround(0.01))
    expect((loaded.scene.getObjectByName('Collision_surface') as THREE.Mesh).geometry.index?.count).toBe(150)
  })

  it('fits the whole animated model when repeated colliders cannot give up their share', async () => {
    const original = await model(root => root.add(root.children[1].clone()))
    const before = original.slice()
    const limit = 626
    const result = await simplifyGeneratedGlb(original, 0.5, limit)
    const loaded = await new GLTFLoader().parseAsync(result.bytes.slice().buffer, '')
    const costs: number[] = []
    loaded.scene.traverse(node => {
      if (node instanceof THREE.Mesh) costs.push(node.geometry.index.count / 3)
    })
    expect(costs.slice(1)).toEqual([50, 50])
    expect(result.originalTriangles).toBe(1252)
    expect(result.triangles).toBe(costs.reduce((a, b) => a + b))
    expect(result.triangles).toBeLessThanOrEqual(limit)
    expect(costs[0]).toBeGreaterThan(510)
    expect(result.maxError).toBeLessThanOrEqual(0.01)
    expect(loaded.animations[0].name).toBe('Wind')
    expect(original).toEqual(before)
  })

  it('reduces the visual mesh and preserves its authored vertex attributes, material, animation and collider', async () => {
    const original = await model()
    const copy = original.slice()
    const result = await simplifyGeneratedGlb(original, 0.5)
    expect(result.originalTriangles).toBe(24 * 24 * 2 + 50)
    expect(result.triangles).toBeLessThan(result.originalTriangles)
    expect(result.bytes.length).toBeLessThan(original.length)
    expect(result.maxError).toBeLessThanOrEqual(0.01)
    expect(original).toEqual(copy)
    const loaded = await new GLTFLoader().parseAsync(result.bytes.slice().buffer, '')
    const surface = loaded.scene.getObjectByName('Dial') as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
    expect(surface.material.roughness).toBe(0.42)
    expect(surface.material.metalness).toBe(0.15)
    const { position, normal, uv } = surface.geometry.attributes
    expect(position.count).toBeLessThan(25 * 25)
    for (let i = 0; i < position.count; i++) {
      expect(uv.getX(i)).toBeCloseTo((position.getX(i) + 1) / 2)
      expect(uv.getY(i)).toBeCloseTo((position.getY(i) + 1) / 2)
      expect(normal.getZ(i)).toBe(1)
    }
    expect(Math.max(...surface.geometry.index!.array)).toBeLessThan(position.count)
    expect((loaded.scene.getObjectByName('Collision_surface') as THREE.Mesh).geometry.index?.count).toBe(150)
    expect(loaded.animations[0].name).toBe('Wind')
    expect([...loaded.animations[0].tracks[0].values]).toEqual([0, 0, 0, 1, 0, 0])
  })

  it('reduces a rigid master above the normal authoring size without truncating large buffer views', async () => {
    const { json, bin } = chunks(await model())
    const data = new Uint8Array(21 * 1024 * 1024)
    data.set(bin)
    data[data.length - 1] = 17
    json.buffers![0].byteLength = data.length
    json.bufferViews!.push({ buffer: 0, byteOffset: bin.length, byteLength: data.length - bin.length })
    const result = await simplifyGeneratedGlb(encodeGlb(json, data), 0.5)
    expect(result.triangles).toBeLessThan(result.originalTriangles)
    expect(chunks(result.bytes).bin.at(-1)).toBe(17)
  })

  it('keeps a sharp UV feature on an otherwise coplanar surface', async () => {
    const source = await model((_, surface) => surface.geometry.attributes.uv.setX(9 * 25 + 11, 8))
    const result = await simplifyGeneratedGlb(source, 0.12)
    const loaded = await new GLTFLoader().parseAsync(result.bytes.slice().buffer, '')
    const surface = loaded.scene.getObjectByName('Dial') as THREE.Mesh
    const uv = surface.geometry.attributes.uv
    expect(result.triangles).toBeLessThan(500)
    expect(Math.max(...uv.array)).toBe(8)
  })

  it('keeps nonindexed primitives, embedded texture bytes and relative library image paths in a mixed model', async () => {
    const geometry = new THREE.PlaneGeometry(2, 2, 2, 2).toNonIndexed()
    const source = await model(root => {
      const plaque = new THREE.Mesh(geometry)
      plaque.name = 'Plaque'
      root.add(plaque)
    })
    const { json, bin } = chunks(source)
    const png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII='), c => c.charCodeAt(0))
    const data = new Uint8Array(bin.length + png.length)
    data.set(bin)
    data.set(png, bin.length)
    json.buffers![0].byteLength = data.length
    const view = json.bufferViews!.push({ buffer: 0, byteOffset: bin.length, byteLength: png.length }) - 1
    json.images = [{ bufferView: view, mimeType: 'image/png' }, { uri: 'materials/T_Wood_N.jpg' }]
    json.textures = [{ source: 0 }, { source: 1 }]
    const material = json.materials![0]
    material.pbrMetallicRoughness!.baseColorTexture = { index: 0 }
    material.normalTexture = { index: 1 }
    json.extensionsUsed = ['EXT_materials_bump']
    material.extensions = { EXT_materials_bump: { bumpTexture: { index: 0 }, bumpFactor: 0.2 } }

    const result = await simplifyGeneratedGlb(encodeGlb(json, data), 0.5)
    expect(result.originalTriangles).toBe(1210)
    expect(result.triangles).toBeLessThan(1210)
    const output = chunks(result.bytes)
    expect(output.json.images).toEqual(json.images)
    expect(output.json.materials).toEqual(json.materials)
    const imageStart = output.json.bufferViews![view].byteOffset!
    expect(output.bin.subarray(imageStart, imageStart + png.length)).toEqual(png)
    const meshId = json.nodes!.find(n => n.name === 'Plaque')!.mesh!
    const primitive = output.json.meshes![meshId].primitives[0]
    expect(primitive.indices).toBeUndefined()
    const position = output.json.accessors![primitive.attributes.POSITION]
    const points = output.json.bufferViews![position.bufferView!]
    expect(new Float32Array(output.bin.buffer, output.bin.byteOffset + points.byteOffset!, position.count * 3)).toEqual(geometry.attributes.position.array)
  })

  it('trims the rigid parts of a model without touching its skin or morph targets', async () => {
    const source = await model((root, surface) => {
      const fabric = surface.geometry.clone()
      const n = fabric.attributes.position.count
      fabric.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(4 * n), 4))
      fabric.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(4 * n).map((_, i) => i % 4 ? 0 : 1), 4))
      const bone = new THREE.Bone()
      const flag = new THREE.SkinnedMesh(fabric, surface.material)
      flag.name = 'Cloth'
      flag.add(bone)
      flag.bind(new THREE.Skeleton([bone]))
      const face = surface.geometry.clone()
      face.morphAttributes.position = [face.attributes.position.clone().setZ(0, 1)]
      const mask = new THREE.Mesh(face, surface.material)
      mask.name = 'Mask'
      root.add(flag, mask)
    })
    const result = await simplifyGeneratedGlb(source, 'craft')
    const { scene } = await new GLTFLoader().parseAsync(result.bytes.slice().buffer, '')
    const cloth = scene.getObjectByName('Cloth') as THREE.SkinnedMesh
    const mask = scene.getObjectByName('Mask') as THREE.Mesh
    expect((scene.getObjectByName('Dial') as THREE.Mesh).geometry.index!.count).toBeLessThan(24 * 24 * 6)
    expect(cloth.skeleton.bones).toHaveLength(1)
    expect(cloth.geometry.index!.count).toBe(24 * 24 * 6)
    expect(mask.geometry.morphAttributes.position?.[0].getZ(0)).toBe(1)
    expect(mask.geometry.index!.count).toBe(24 * 24 * 6)
  })

  it('rejects deforming geometry and invalid requests without modifying the source', async () => {
    const { json, bin } = chunks(await model())
    json.meshes![0].primitives[0].targets = [{ POSITION: 0 }]
    const source = encodeGlb(json, bin)
    const copy = source.slice()
    await expect(simplifyGeneratedGlb(source, 0.5)).rejects.toThrow('morph')
    await expect(simplifyGeneratedGlb(source, NaN)).rejects.toThrow('ratio')
    expect(source).toEqual(copy)
  })

  it('preserves the original when the requested fraction would remove no triangle', async () => {
    const bytes = await model()
    expect((await simplifyGeneratedGlb(bytes, 0.99999)).bytes).toBe(bytes)
  })
})
