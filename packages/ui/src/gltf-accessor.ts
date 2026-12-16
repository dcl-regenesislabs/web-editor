import { object } from '@dcl-editor/contract'

type Row = Record<string, unknown>
export interface Accessor {
  count: number
  read(vertex: number, channel: number): number
}

export function row(source: unknown, id: unknown): Row | undefined {
  if (!Array.isArray(source) || typeof id !== 'number' || !Number.isSafeInteger(id)) return
  return object(source[id]) ? source[id] : undefined
}

function natural(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function accessor(gltf: Row, bin: Uint8Array, id: unknown, type: 'SCALAR' | 'VEC3' | 'VEC4' | 'MAT4'): Accessor | undefined {
  const a = row(gltf.accessors, id)
  const view = row(gltf.bufferViews, a?.bufferView)
  if (!a || !view || a.type !== type || a.sparse || view.buffer !== 0 ||
      row(gltf.buffers, 0)?.uri !== undefined || (object(view.extensions) && view.extensions.EXT_meshopt_compression)) return
  const width = type === 'MAT4' ? 16 : type === 'VEC4' ? 4 : type === 'VEC3' ? 3 : 1
  const component = a.componentType
  if (type === 'SCALAR') {
    if (a.normalized || (component !== 5121 && component !== 5123 && component !== 5125)) return
  } else if (component !== 5126 && component !== 5121 && component !== 5123) return
  if (type === 'MAT4' && component !== 5126) return
  const bytes = component === 5126 || component === 5125 ? 4 : component === 5123 ? 2 : 1
  const size = width * bytes, start = a.byteOffset ?? 0, base = view.byteOffset ?? 0, stride = view.byteStride ?? size
  if (!natural(a.count) || !a.count || !natural(start) || !natural(base) || !natural(stride) || stride < size ||
      !natural(view.byteLength) || base + view.byteLength > bin.byteLength || start + (a.count - 1) * stride + size > view.byteLength) return
  const data = new DataView(bin.buffer, bin.byteOffset + base, view.byteLength)
  const divisor = a.normalized && bytes < 4 ? 2 ** (8 * bytes) - 1 : 1
  return {
    count: a.count,
    read(i, k) {
      const offset = start + i * stride + k * bytes
      if (component === 5126) return data.getFloat32(offset, true)
      if (component === 5125) return data.getUint32(offset, true)
      return (component === 5123 ? data.getUint16(offset, true) : data.getUint8(offset)) / divisor
    }
  }
}
