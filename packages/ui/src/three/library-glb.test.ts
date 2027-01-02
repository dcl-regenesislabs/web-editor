import { describe, expect, it } from 'vitest'
import * as T from 'three'
import { grainUVs, libraryGeometry, externalizeLibraryImages } from './library-glb'

// a GLB with geometry bytes, a library material's three maps and a model-own image, in that order in the BIN
function glb(): ArrayBuffer {
  const geometry = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])
  const maps = new Uint8Array(300).fill(9)
  const ownPng = new Uint8Array([7, 7, 7, 7])
  const bin = new Uint8Array([...geometry, ...maps, ...ownPng])
  const json = {
    asset: { version: '2.0' },
    buffers: [{ byteLength: bin.length }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: 8 }, { buffer: 0, byteOffset: 8, byteLength: 100 }, { buffer: 0, byteOffset: 108, byteLength: 100 },
      { buffer: 0, byteOffset: 208, byteLength: 100 }, { buffer: 0, byteOffset: 308, byteLength: 4 }
    ],
    images: [1, 2, 3, 4].map((bufferView) => ({ bufferView, mimeType: 'image/png' })),
    textures: [{ source: 0 }, { source: 1 }, { source: 2 }, { source: 3 }],
    materials: [
      { extras: { library: 'stone-blocks' }, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 } }, normalTexture: { index: 1 } },
      { pbrMetallicRoughness: { baseColorTexture: { index: 3 } } }
    ]
  }
  const text = new TextEncoder().encode(JSON.stringify(json))
  const jsonChunk = new Uint8Array((text.length + 3) & ~3).fill(0x20)
  jsonChunk.set(text)
  const out = new Uint8Array(28 + jsonChunk.length + bin.length)
  const w = new DataView(out.buffer)
  w.setUint32(0, 0x46546c67, true); w.setUint32(4, 2, true); w.setUint32(8, out.length, true)
  w.setUint32(12, jsonChunk.length, true); w.setUint32(16, 0x4e4f534a, true); out.set(jsonChunk, 20)
  w.setUint32(20 + jsonChunk.length, bin.length, true); w.setUint32(24 + jsonChunk.length, 0x004e4942, true)
  out.set(bin, 28 + jsonChunk.length)
  return out.buffer
}

function read(buffer: ArrayBuffer) {
  const view = new DataView(buffer)
  const jsonLength = view.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)))
  const bin = new Uint8Array(buffer, 28 + jsonLength, view.getUint32(20 + jsonLength, true))
  const slice = (i: number) => [...bin.subarray(json.bufferViews[i].byteOffset, json.bufferViews[i].byteOffset + json.bufferViews[i].byteLength)]
  return { json, bin, slice, length: view.getUint32(8, true) }
}

describe('library images leaving a GLB', () => {
  it('points each map of a library material at its shared file, drops their bytes and keeps everything else intact', () => {
    const { glb: out, used } = externalizeLibraryImages(glb())
    const { json, bin, slice, length } = read(out)
    expect(used).toEqual(['stone-blocks'])
    expect(json.images.slice(0, 3)).toEqual([
      { uri: 'materials/T_StoneBlocks_D.jpg', name: 'T_StoneBlocks_D' },
      { uri: 'materials/T_StoneBlocks_N.jpg', name: 'T_StoneBlocks_N' },
      { uri: 'materials/T_StoneBlocks_RM.png', name: 'T_StoneBlocks_RM' }
    ])
    expect(slice(0)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(slice(4)).toEqual([7, 7, 7, 7])
    expect(bin.length).toBe(12)
    expect(json.buffers[0].byteLength).toBe(12)
    expect(length).toBe(out.byteLength)
  })
})

it('projects a procedural part without running its constructor again', () => {
  class Panel extends T.BufferGeometry {
    constructor(width: number) {
      super()
      if (!width) throw Error('Missing panel dimensions')
      this.copy(new T.PlaneGeometry(width, 1).toNonIndexed())
    }
  }
  const original = new Panel(3)
  const mapped = grainUVs(original, 'x')
  const exported = libraryGeometry(mapped, new T.Matrix4(), 1)
  expect(exported.getAttribute('position').count).toBe(4)
  expect(Math.max(...exported.getAttribute('uv').array)).toBe(1.5)
  expect(Math.max(...original.getAttribute('uv').array)).toBe(1)
})

it('exports a valid library tangent even at a collapsed UV face', () => {
  const geo = new T.PlaneGeometry()
  geo.userData.keepUVs = true
  geo.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(8), 2))
  const output = libraryGeometry(geo, new T.Matrix4(), 1)
  const tangent = output.getAttribute('tangent')
  for (let i = 0; i < tangent.count; i++) {
    const v = new T.Vector3().fromBufferAttribute(tangent, i)
    expect(v.length()).toBeCloseTo(1)
    expect(v.z).toBeCloseTo(0)
    expect(Math.abs(tangent.getW(i))).toBe(1)
  }
})
