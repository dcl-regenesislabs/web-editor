import type { GLTF } from '@dcl/gltf-validator-ts'
import { align4, encodeGlb } from './encode-glb'
import { MODEL_GLB_BYTES } from './protocol'

export function unpack(input: Uint8Array, operation: 'textures' | 'mesh' | 'pack' = 'textures') {
  // Only the export worker can pack a draft before enforcing the delivery size.
  const limit = operation === 'pack' ? input.byteLength : MODEL_GLB_BYTES
  if (input.length < 28 || input.length > limit) throw Error(`Expected a generated GLB of up to ${MODEL_GLB_BYTES / 1_000_000} MB.`)
  const bytes = input.byteOffset % 4 === 0 && input.buffer instanceof ArrayBuffer
    ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength) : new Uint8Array(input)
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const binHeader = 20 + view.getUint32(12, true)
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 || view.getUint32(8, true) !== bytes.length ||
      view.getUint32(16, true) !== 0x4e4f534a || binHeader % 4 !== 0 || binHeader + 8 > bytes.length ||
      view.getUint32(binHeader + 4, true) !== 0x004e4942 || binHeader + 8 + view.getUint32(binHeader, true) !== bytes.length) {
    throw Error('Expected a GLB 2.0 file with a JSON and a binary chunk.')
  }
  const json: GLTF = JSON.parse(new TextDecoder().decode(bytes.subarray(20, binHeader)))
  const bin = bytes.subarray(binHeader + 8)
  const buffer = json.buffers?.[0]
  if (json.asset?.version !== '2.0' || json.buffers?.length !== 1 || !buffer || buffer.uri !== undefined ||
      !Number.isSafeInteger(buffer.byteLength) || buffer.byteLength <= 0 || align4(buffer.byteLength) !== bin.length ||
      !json.accessors || !json.meshes || !json.bufferViews) throw Error('Expected generated geometry in one embedded buffer.')
  const supported = (name: unknown) => typeof name === 'string' && (
    /^(KHR_materials_\w+|KHR_texture_transform|EXT_materials_bump)$/.test(name) ||
    (operation === 'textures' && (name === 'EXT_mesh_gpu_instancing' || name === 'KHR_mesh_quantization'))
  )
  for (const extensions of [json.extensionsUsed, json.extensionsRequired]) {
    if (extensions === undefined) continue
    if (!Array.isArray(extensions) || !extensions.every(supported)) {
      throw Error('Cannot preserve this GLB extension during optimization.')
    }
  }
  let length = 0
  const parts = json.bufferViews.map(v => {
    const start = v.byteOffset ?? 0
    length += align4(v.byteLength)
    if (v.buffer !== 0 || !Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(v.byteLength) ||
        v.byteLength <= 0 || start + v.byteLength > buffer.byteLength || length > limit) throw Error('Invalid GLB buffer view.')
    return bin.subarray(start, start + v.byteLength)
  })
  return { json, accessors: json.accessors, meshes: json.meshes, views: json.bufferViews, parts, buffer }
}

export type Model = ReturnType<typeof unpack>

export function repack(model: Model) {
  let length = 0
  for (const [i, part] of model.parts.entries()) {
    model.views[i].byteOffset = length
    model.views[i].byteLength = part.length
    length += align4(part.length)
  }
  const bin = new Uint8Array(length)
  model.parts.forEach((part, i) => bin.set(part, model.views[i].byteOffset!))
  model.buffer.byteLength = length
  return encodeGlb(model.json, bin)
}
