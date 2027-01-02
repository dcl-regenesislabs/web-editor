import { HIGH_DETAIL_CANVAS_SIZE, MODEL_LIMITS } from '../../../contract/src/model-budget'
import { repack, unpack, type Model } from './glb-parts'
import { imageSize } from './image-size'
import { HIGH_DETAIL_GLB_BYTES, HIGH_DETAIL_PIXELS, type ModelDetail } from './protocol'

interface Texture {
  index: number
  bytes: Uint8Array<ArrayBuffer>
  type: string
  width: number
  height: number
}

const limit = MODEL_LIMITS.largestTexture
const validSide = (n: number) => n > 0 && n <= HIGH_DETAIL_CANVAS_SIZE && (n & (n - 1)) === 0

export function embeddedTextures(model: Model): Texture[] {
  const textures = new Map<number, Texture>()
  let pixels = 0
  for (const image of model.json.images ?? []) {
    const index = image.bufferView
    if (index === undefined && image.uri && !image.uri.startsWith('data:')) continue
    if (index === undefined || !Number.isSafeInteger(index) || !model.parts[index] || image.uri !== undefined) {
      throw Error('Expected an embedded model texture.')
    }
    const bytes = model.parts[index]
    const size = imageSize(bytes)
    const type = bytes[0] === 0x89 ? 'image/png' : 'image/jpeg'
    if (!size || type !== image.mimeType || !validSide(size.width) || !validSide(size.height)) {
      throw Error(`Use power-of-two PNG or JPEG textures up to ${HIGH_DETAIL_CANVAS_SIZE} px for source artwork.`)
    }
    pixels += size.width * size.height
    if (pixels > HIGH_DETAIL_PIXELS) throw Error('Embedded images exceed 32 megapixels in total.')
    textures.set(index, { index, bytes, type, ...size })
  }
  for (const accessor of model.accessors) {
    for (const index of [accessor.bufferView, accessor.sparse?.indices.bufferView, accessor.sparse?.values.bufferView]) {
      if (index !== undefined && textures.has(index)) throw Error('Cannot resize a texture shared with model data.')
    }
  }
  return [...textures.values()]
}

export function texturePlan(model: Model, detail?: ModelDetail): Texture[] {
  const maxSide = detail === 'compact' ? limit / 2 : limit
  return embeddedTextures(model).flatMap(texture => {
    const divisor = Math.max(texture.width, texture.height) / maxSide
    if (divisor <= 1) return []
    return [{ ...texture, width: Math.max(1, texture.width / divisor), height: Math.max(1, texture.height / divisor) }]
  })
}

async function resize({ bytes, type, width, height }: Texture) {
  const bitmap = await createImageBitmap(new Blob([bytes], { type }), {
    resizeWidth: width, resizeHeight: height, resizeQuality: 'high', colorSpaceConversion: 'none'
  })
  const canvas = new OffscreenCanvas(width, height)
  try {
    const context = canvas.getContext('2d')
    if (!context) throw Error('Cannot resize model textures in this browser.')
    context.drawImage(bitmap, 0, 0, width, height)
  } finally {
    bitmap.close()
  }
  const blob = await canvas.convertToBlob({ type, quality: 0.95 })
  if (blob.type !== type) throw Error('Could not preserve the model texture format.')
  return new Uint8Array(await blob.arrayBuffer())
}

export async function fitTextures<T extends ArrayBufferLike>(bytes: Uint8Array<T>, resample = resize, detail?: ModelDetail) {
  const model = unpack(bytes)
  const textures = texturePlan(model, detail)
  for (const texture of textures) model.parts[texture.index] = await resample(texture)
  return textures.length ? repack(model) : bytes
}

export async function fitTextureBytes(bytes: Uint8Array<ArrayBuffer>, maxBytes: number, resample = resize) {
  if (bytes.length <= maxBytes || bytes.length > HIGH_DETAIL_GLB_BYTES) return bytes
  const model = unpack(bytes)
  const maps = embeddedTextures(model).filter(t => Math.max(t.width, t.height) === limit)
  let excess = bytes.length - maxBytes
  if (maps.reduce((sum, t) => sum + t.bytes.length, 0) <= excess) return bytes
  for (const map of maps.sort((a, b) => b.bytes.length - a.bytes.length)) {
    const smaller = await resample({ ...map, width: Math.max(1, map.width / 2), height: Math.max(1, map.height / 2) })
    if (smaller.length >= map.bytes.length) continue
    model.parts[map.index] = smaller
    excess -= map.bytes.length - smaller.length
    if (excess <= 0) {
      const result = repack(model)
      if (result.length <= maxBytes) return result
    }
  }
  return bytes
}
