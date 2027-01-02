import { describe, expect, it, vi } from 'vitest'
import { encodeGlb } from './encode-glb'
import { repack, unpack } from './glb-parts'
import { simplifyGeneratedGlb } from './simplify-glb'
import { fitTextureBytes, fitTextures, texturePlan } from './texture-delivery'

function png(width: number, height: number) {
  const header = new DataView(new ArrayBuffer(24))
  header.setUint32(0, 0x89504e47)
  header.setUint32(16, width)
  header.setUint32(20, height)
  return new Uint8Array(header.buffer)
}

function fixture(...textures: Uint8Array[]) {
  const parts = [...textures, new Uint8Array([10, 20, 30, 40])]
  const bin = new Uint8Array(parts.flatMap(part => [...part]))
  let offset = 0
  const bufferViews = parts.map(part => {
    const byteOffset = offset
    offset += part.length
    return { buffer: 0, byteOffset, byteLength: part.length }
  })
  return encodeGlb({
    asset: { version: '2.0' }, meshes: [], buffers: [{ byteLength: bin.length }], bufferViews,
    accessors: [{ bufferView: textures.length }], skins: [{ joints: [1] }],
    images: [...textures.map((_, bufferView) => ({ bufferView, mimeType: 'image/png' })), { uri: 'materials/stone.jpg' }]
  }, bin)
}

describe('generated texture delivery', () => {
  it('fits an oversized export by resizing the largest map and retaining the other maps and geometry', async () => {
    const large = new Uint8Array(1024)
    large.set(png(1024, 512))
    const first = png(1024, 1024)
    const master = fixture(first, large)
    const resize = vi.fn(async ({ width, height }) => png(width, height))
    const packed = await fitTextureBytes(master, master.length - 500, resize)
    expect(resize).toHaveBeenCalledTimes(1)
    expect(unpack(packed).parts).toEqual([first, png(512, 256), new Uint8Array([10, 20, 30, 40])])
    expect(await fitTextureBytes(master, master.length, resize)).toBe(master)
    expect(await fitTextureBytes(master, 10, resize)).toBe(master)
    expect(resize).toHaveBeenCalledTimes(1)
  })

  it('keeps the aspect ratio of portrait and landscape images without disturbing the source or other views', async () => {
    const master = fixture(png(512, 2048), png(4096, 1024), png(1024, 128))
    const resized = await fitTextures(master, async ({ width, height }) => png(width, height))
    const result = unpack(resized)
    expect(result.parts).toEqual([png(256, 1024), png(1024, 256), png(1024, 128), new Uint8Array([10, 20, 30, 40])])
    expect(result.json.images).toEqual(unpack(master).json.images)
    expect(result.json.skins).toEqual(unpack(master).json.skins)
    expect(texturePlan(unpack(master)).map(t => t.bytes)).toEqual([png(512, 2048), png(4096, 1024)])
  })

  it('scales large background art proportionally and keeps smaller maps intact', async () => {
    const master = fixture(png(1024, 512), png(256, 512))
    const compact = await fitTextures(master, async ({ width, height }) => png(width, height), 'compact')
    expect(unpack(compact).parts.slice(0, 2)).toEqual([png(512, 256), png(256, 512)])
    expect(await fitTextures(master, vi.fn(), 'repeat')).toBe(master)
  })

  it('keeps instance transforms when resizing without mesh reduction', async () => {
    const model = unpack(fixture(png(2048, 512)))
    const translations = new Uint8Array(new Float32Array([2, 3, 4]).buffer)
    model.json.extensionsUsed = ['EXT_mesh_gpu_instancing', 'KHR_mesh_quantization']
    model.json.nodes = [{ extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 0 } } } }]
    model.parts[1] = translations
    model.accessors[0] = { bufferView: 1, componentType: 5126, count: 1, type: 'VEC3' }
    const bytes = repack(model)
    const result = unpack(await fitTextures(bytes, async () => png(1024, 256)))
    expect(result.json.nodes).toEqual(model.json.nodes)
    expect(result.parts[1]).toEqual(translations)
    await expect(simplifyGeneratedGlb(bytes, 0.5)).rejects.toThrow(/extension/)
  })

  it('skips compliant images and shared files without re-encoding the GLB', async () => {
    const master = fixture(png(1024, 512))
    const resize = vi.fn()
    expect(await fitTextures(master, resize)).toBe(master)
    expect(resize).not.toHaveBeenCalled()
  })

  it('rejects invalid artwork before decoding any pixels', async () => {
    const resize = vi.fn()
    await expect(fitTextures(fixture(png(2048, 512), png(300, 128)), resize)).rejects.toThrow(/power-of-two/)
    await expect(fitTextures(fixture(png(8192, 512)), resize)).rejects.toThrow(/4096/)
    const full = png(4096, 4096)
    await expect(fitTextures(fixture(full, full, full), resize)).rejects.toThrow(/32 megapixels/)
    expect(resize).not.toHaveBeenCalled()
  })

  it('refuses to rewrite a buffer view used by an accessor', () => {
    const model = unpack(fixture(png(2048, 512)))
    model.accessors[0].bufferView = 0
    expect(() => texturePlan(model)).toThrow(/shared with model data/)
  })
})
