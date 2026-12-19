import { describe, expect, it } from 'vitest'
import { inspectModel } from './model-info'
import { fitModelHeight } from './ai/model-placement'
import { encodeGlb } from './three/encode-glb'

function model(extra: Record<string, unknown> = {}) {
  return new TextEncoder().encode(JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ min: [0, 0, 0], max: [1, 2, 3], count: 36 }], ...extra
  }))
}

describe('model inspection for assistant placement', () => {
  it('fits a centimetre-authored skin using its weighted joints and inverse bind matrices', () => {
    const bin = new Uint8Array(36 + 12 + 12 + 128)
    new Float32Array(bin.buffer, 0, 9).set([0, 0, 0, 0, 200, 0, 100, 0, 0])
    bin.set([0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0], 36)
    bin.set([255, 0, 0, 0, 127, 128, 0, 0, 255, 0, 0, 0], 48)
    const bind = [0.01, 0, 0, 0, 0, 0.01, 0, 0, 0, 0, 0.01, 0, 0, 0, 0, 1]
    new Float32Array(bin.buffer, 60).set([...bind, ...bind])
    const gltf = {
      asset: { version: '2.0' }, scenes: [{ nodes: [0, 1] }],
      nodes: [{ mesh: 0, skin: 0, scale: [0.0001, 0.0001, 0.0001] }, { children: [2], translation: [1, 0, 0] }, { translation: [0, 1, 0] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }] }],
      skins: [{ joints: [1, 2], inverseBindMatrices: 3 }], buffers: [{ byteLength: bin.length }],
      bufferViews: [[0, 36], [36, 12], [48, 12], [60, 128]].map(([byteOffset, byteLength]) => ({ buffer: 0, byteOffset, byteLength })),
      accessors: [
        { bufferView: 0, count: 3, componentType: 5126, type: 'VEC3', min: [0, 0, 0], max: [100, 200, 0] },
        { bufferView: 1, count: 3, componentType: 5121, type: 'VEC4' },
        { bufferView: 2, count: 3, componentType: 5121, type: 'VEC4', normalized: true },
        { bufferView: 3, count: 2, componentType: 5126, type: 'MAT4' }
      ]
    }
    const { bounds } = inspectModel(encodeGlb(gltf, bin))
    expect(bounds?.min.x).toBeCloseTo(-2)
    expect(bounds?.size.y).toBeCloseTo(2 + 128 / 255)
    expect(fitModelHeight(bounds, 5).scale.y).toBeCloseTo(5 / (2 + 128 / 255))
    const external = { ...gltf, buffers: [{ byteLength: bin.length, uri: 'skeleton.bin' }] }
    const unavailable = inspectModel(new TextEncoder().encode(JSON.stringify(external)))
    expect(unavailable.bounds).toBeNull()
    expect(() => fitModelHeight(unavailable.bounds, 5)).toThrow('no reliable bounds')
  })

  it('uses the chosen scene, nested transforms and the Bevy SDK coordinate conversion', () => {
    const info = inspectModel(model({
      scenes: [{ nodes: [0] }, { nodes: [2] }],
      nodes: [{ translation: [4, 1, 2], scale: [2, 3, 4], children: [1] }, { mesh: 0, translation: [1, 0, 0] }, { mesh: 0, scale: [100, 100, 100] }]
    }))
    expect(info.bounds).toEqual({ min: { x: -8, y: 1, z: 2 }, max: { x: -6, y: 7, z: 14 }, size: { x: 2, y: 6, z: 12 } })
    expect(info.triangles).toBe(12)
  })

  it('transforms all eight corners for rotation and negative scales', () => {
    const info = inspectModel(model({ nodes: [{ mesh: 0, rotation: [0, Math.SQRT1_2, 0, Math.SQRT1_2], scale: [-2, 1, 1] }] }))
    expect(info.bounds?.min.x).toBeCloseTo(-3)
    expect(info.bounds?.max.x).toBeCloseTo(0)
    expect(info.bounds?.min.z).toBeCloseTo(0)
    expect(info.bounds?.max.z).toBeCloseTo(2)
  })

  it('reads matrix transforms, collider names and their triangles outside the bounds, dependencies and exact animation names', () => {
    const info = inspectModel(model({
      nodes: [{ mesh: 0, matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 3, 4, 5, 1], children: [1] }, { name: 'wall_collider', mesh: 0, scale: [50, 50, 50] }],
      images: [{ uri: 'textures/paint.png' }, { uri: 'data:image/png;base64,AA==' }],
      animations: [{ name: 'Armature|Walk' }], materials: [{ name: 'wood' }]
    }))
    expect(info.bounds?.min).toEqual({ x: -4, y: 4, z: 5 })
    expect(info.colliderNodes).toEqual(['wall_collider'])
    expect([info.triangles, info.primitives]).toEqual([24, 2])
    expect(info.externalResources).toEqual(['textures/paint.png'])
    expect(info.animations).toEqual(['Armature|Walk'])
  })

  it('returns unknown bounds instead of making up the size of an incomplete model', () => {
    expect(inspectModel(model({ accessors: [{ count: 3 }] })).bounds).toBeNull()
    expect(inspectModel(model({ nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: {} } }] })).bounds).toBeNull()
  })

  it('reports the last timestamp and authored keys per track, including shared time samplers', () => {
    const sampler = { input: 1, output: 2 }
    const channels = [{ sampler: 0 }, { sampler: 0 }]
    const info = inspectModel(model({
      accessors: [{ count: 3 }, { type: 'SCALAR', count: 4, min: [0.5], max: [3.25] }, {}, { type: 'SCALAR', count: 2 }],
      animations: [{ name: 'Lift', channels, samplers: [sampler] }, { name: 'Open', channels, samplers: [{ ...sampler, input: 3 }] }]
    }))
    expect(info.clipDetails).toEqual([
      { name: 'Lift', tracks: 2, keyframes: 8, durationSeconds: 3.25 }, { name: 'Open', tracks: 2, keyframes: 4, durationSeconds: null }
    ])
  })

  it('distinguishes motion from fixed poses in exported GLB bytes and leaves splines unknown', () => {
    const bin = new Uint8Array(new Float32Array([0, 0.5, 1, 0, 0, 0, 1, 0, 0, 0, -1, 0, 0, 0, 1]).buffer)
    const animation = (path: string, output: number, interpolation = 'LINEAR') => ({
      channels: [{ sampler: 0, target: { node: 0, path } }], samplers: [{ input: 1, output, interpolation }]
    })
    const info = inspectModel(encodeGlb({
      asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{}],
      buffers: [{ byteLength: bin.length }], bufferViews: [{ buffer: 0, byteLength: bin.length }],
      accessors: [
        { bufferView: 0, byteOffset: 12, componentType: 5126, count: 3, type: 'VEC4' },
        { bufferView: 0, componentType: 5126, count: 3, type: 'SCALAR', max: [1] },
        { bufferView: 0, byteOffset: 12, componentType: 5126, count: 3, type: 'VEC3' }
      ],
      animations: [animation('rotation', 0), animation('translation', 2, 'STEP'), animation('rotation', 0, 'CUBICSPLINE')]
    }, bin))
    expect(info.clipDetails.map(c => c.changing)).toEqual([false, true, undefined])
  })

  it('rejects cyclic hierarchies and malformed model data', () => {
    expect(() => inspectModel(model({ nodes: [{ children: [0] }] }))).toThrow('hierarchy')
    expect(() => inspectModel(model({ nodes: [{ mesh: 99 }] }))).toThrow('index')
    expect(() => inspectModel(new Uint8Array([0x67, 0x6c, 0x54, 0x46]))).toThrow('header')
  })
})

describe('embedded texture sizes', () => {
  it('reads the largest side from the image headers inside a GLB, and the sides DCL would not take', () => {
    const png = new Uint8Array(24)
    const p = new DataView(png.buffer)
    p.setUint32(0, 0x89504e47); p.setUint32(16, 1024); p.setUint32(20, 256)
    // a JPEG with one APP0 segment, then a baseline start-of-frame of 300 wide by 600 high
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x58, 0x01, 0x2c, 0x03, 0, 0, 0, 0])
    const bin = new Uint8Array(png.length + jpeg.length + 2)
    bin.set(png); bin.set(jpeg, png.length)
    const json = new TextEncoder().encode(JSON.stringify({
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: png.length }, { buffer: 0, byteOffset: png.length, byteLength: jpeg.length }],
      images: [{ bufferView: 0, mimeType: 'image/png' }, { bufferView: 1, mimeType: 'image/jpeg' }]
    }))
    const jsonChunk = new Uint8Array((json.length + 3) & ~3).fill(0x20)
    jsonChunk.set(json)
    const glb = new Uint8Array(28 + jsonChunk.length + bin.length)
    const w = new DataView(glb.buffer)
    w.setUint32(0, 0x46546c67, true); w.setUint32(4, 2, true); w.setUint32(8, glb.length, true)
    w.setUint32(12, jsonChunk.length, true); w.setUint32(16, 0x4e4f534a, true); glb.set(jsonChunk, 20)
    w.setUint32(20 + jsonChunk.length, bin.length, true); w.setUint32(24 + jsonChunk.length, 0x004e4942, true)
    glb.set(bin, 28 + jsonChunk.length)
    expect(inspectModel(glb).largestImage).toBe(1024)
    expect(inspectModel(glb).textureProblems).toEqual(['300x600 is not a power of two'])
    // the JPEG made 2048 high: now it is the largest
    glb.set([0x08, 0x00], 28 + jsonChunk.length + png.length + 13)
    expect(inspectModel(glb).largestImage).toBe(2048)
    glb.set([0x01, 0x00], 28 + jsonChunk.length + png.length + 15)
    expect(inspectModel(glb).textureProblems).toEqual(['256x2048 is over 1024'])
    expect(inspectModel(glb, 'generated').textureProblems).toEqual(['256x2048 is over 1024'])
  })

  it('requires measurable generated exports while allowing references to shared maps', () => {
    expect(inspectModel(model({ images: [{ uri: 'materials/T_Wood_N.jpg' }] }), 'generated').textureProblems).toEqual([])
    expect(inspectModel(model({ images: [{ uri: 'data:image/png;base64,YQ==' }] }), 'generated').textureProblems)
      .toContain('expected embedded PNG or JPEG images with readable dimensions')
  })

  it('rejects a shared URI that also claims an embedded image buffer', () => {
    const png = new Uint8Array(24)
    const header = new DataView(png.buffer)
    header.setUint32(0, 0x89504e47)
    header.setUint32(16, 1024)
    header.setUint32(20, 1024)
    const glb = encodeGlb({
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: png.length }],
      images: [{ uri: 'materials/T_Wood_N.jpg', bufferView: 0 }, { bufferView: 42 }]
    }, png)
    expect(inspectModel(glb, 'generated').textureProblems).toContain('expected embedded PNG or JPEG images with readable dimensions')
  })

  it('measures the combined generated image size independently of what the script requested', () => {
    const png = new Uint8Array(24)
    const header = new DataView(png.buffer)
    header.setUint32(0, 0x89504e47)
    header.setUint32(16, 4096)
    header.setUint32(20, 4096)
    const glb = encodeGlb({
      asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [] }],
      bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: png.length }],
      images: Array.from({ length: 3 }, () => ({ bufferView: 0, mimeType: 'image/png' }))
    }, png)
    expect(inspectModel(glb, 'generated').textureProblems).toContain('embedded images exceed 32 megapixels in total')
  })
})
