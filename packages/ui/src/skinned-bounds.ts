import { object } from '@dcl-editor/contract'
import { Matrix, Vector3 } from '@dcl/sdk/math'

type Row = Record<string, unknown>
interface Accessor {
  count: number
  read(vertex: number, channel: number): number
}

function row(source: unknown, id: unknown): Row | undefined {
  if (!Array.isArray(source) || typeof id !== 'number' || !Number.isSafeInteger(id)) return
  return object(source[id]) ? source[id] : undefined
}

function natural(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function accessor(gltf: Row, bin: Uint8Array, id: unknown, type: 'VEC3' | 'VEC4' | 'MAT4'): Accessor | undefined {
  const a = row(gltf.accessors, id)
  const view = row(gltf.bufferViews, a?.bufferView)
  if (!a || !view || a.type !== type || a.sparse || view.buffer !== 0 ||
      row(gltf.buffers, 0)?.uri !== undefined || (object(view.extensions) && view.extensions.EXT_meshopt_compression)) return
  const width = type === 'MAT4' ? 16 : type === 'VEC4' ? 4 : 3
  const component = a.componentType
  if (component !== 5126 && component !== 5121 && component !== 5123) return
  if (type === 'MAT4' && component !== 5126) return
  const bytes = component === 5126 ? 4 : component === 5123 ? 2 : 1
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
      return (component === 5123 ? data.getUint16(offset, true) : data.getUint8(offset)) / divisor
    }
  }
}

export function measureSkinnedMeshes(gltf: Row, bin: Uint8Array, worlds: Map<number, Matrix.ReadonlyMatrix>,
  meshes: Map<number, Set<number>>, include: (p: Vector3.MutableVector3) => void): boolean {
  const source = Vector3.Zero(), transformed = Vector3.Zero(), sum = Vector3.Zero()
  // A small file can reuse the same vertices across many skins and weight sets.
  let remainingWeightSets = 2_000_000
  for (const [skinId, meshIds] of meshes) {
    const skin = row(gltf.skins, skinId)
    if (!skin || !Array.isArray(skin.joints)) return false
    const inverse = accessor(gltf, bin, skin.inverseBindMatrices, 'MAT4')
    if (skin.inverseBindMatrices !== undefined && (!inverse || inverse.count < skin.joints.length)) return false
    const joints: Matrix.ReadonlyMatrix[] = []
    for (const [i, id] of skin.joints.entries()) {
      const world = typeof id === 'number' && worlds.get(id)
      if (!world) return false
      const bind = inverse ? Array.from({ length: 16 }, (_, k) => inverse.read(i, k)) as Matrix.Matrix4x4 : undefined
      joints.push(bind ? Matrix.multiply(Matrix.fromArray(bind), world) : world)
    }
    for (const meshId of meshIds) {
      const primitives = row(gltf.meshes, meshId)?.primitives
      if (!Array.isArray(primitives)) return false
      for (const primitive of primitives) {
        if (!object(primitive) || !object(primitive.attributes) || (Array.isArray(primitive.targets) && primitive.targets.length > 0) ||
            (object(primitive.extensions) && primitive.extensions.KHR_draco_mesh_compression)) return false
        const attrs = primitive.attributes
        const positions = accessor(gltf, bin, attrs.POSITION, 'VEC3')
        if (!positions) return false
        const influences: { indices: Accessor; weights: Accessor }[] = []
        for (const key of Object.keys(attrs).filter(k => /^JOINTS_\d+$/.test(k))) {
          const indices = accessor(gltf, bin, attrs[key], 'VEC4')
          const weights = accessor(gltf, bin, attrs[key.replace('JOINTS_', 'WEIGHTS_')], 'VEC4')
          if (indices?.count !== positions.count || weights?.count !== positions.count) return false
          influences.push({ indices, weights })
        }
        if (!influences.length) return false
        remainingWeightSets -= positions.count * influences.length
        if (remainingWeightSets < 0) return false
        for (let v = 0; v < positions.count; v++) {
          source.x = positions.read(v, 0)
          source.y = positions.read(v, 1)
          source.z = positions.read(v, 2)
          sum.x = sum.y = sum.z = 0
          let total = 0
          for (const { indices, weights } of influences) {
            for (let k = 0; k < 4; k++) {
              const weight = weights.read(v, k)
              if (weight === 0) continue
              const joint = joints[indices.read(v, k)]
              if (!joint || !Number.isFinite(weight) || weight < 0) return false
              Vector3.transformCoordinatesToRef(source, joint, transformed)
              sum.x += weight * transformed.x
              sum.y += weight * transformed.y
              sum.z += weight * transformed.z
              total += weight
            }
          }
          if (!total) return false
          sum.x /= total
          sum.y /= total
          sum.z /= total
          include(sum)
        }
      }
    }
  }
  return true
}
