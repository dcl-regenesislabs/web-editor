import type { GLTF, GLTFAccessor } from '@dcl/gltf-validator-ts'
import { MeshoptSimplifier } from 'meshoptimizer/meshopt_simplifier.module.js'
import { align4, encodeGlb } from './encode-glb'
import { HIGH_DETAIL_GLB_BYTES } from './protocol'

const RELATIVE_ERROR = 0.01
const VECTOR_SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
const INDEX_ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array } as const

function unpack(input: Uint8Array) {
  if (input.length < 28 || input.length > HIGH_DETAIL_GLB_BYTES) throw Error(`Expected a generated GLB of up to ${HIGH_DETAIL_GLB_BYTES / 1_000_000} MB.`)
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
  if (json.skins?.length || json.accessors.some(a => a.sparse) || json.meshes.some(m => m.primitives.some(p => p.targets?.length))) {
    throw Error('Mesh reduction supports rigid meshes and node animations. Skinning, morph targets and sparse accessors are unsupported.')
  }
  for (const extensions of [json.extensionsUsed, json.extensionsRequired]) {
    if (extensions === undefined) continue
    if (!Array.isArray(extensions) || extensions.some(name => typeof name !== 'string' || !/^(KHR_materials_\w+|KHR_texture_transform)$/.test(name))) {
      throw Error('Mesh reduction cannot preserve this GLB extension.')
    }
  }
  let length = 0
  const parts = json.bufferViews.map(v => {
    const start = v.byteOffset ?? 0
    length += align4(v.byteLength)
    if (v.buffer !== 0 || !Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(v.byteLength) ||
        v.byteLength <= 0 || start + v.byteLength > buffer.byteLength || length > HIGH_DETAIL_GLB_BYTES) throw Error('Invalid GLB buffer view.')
    return bin.subarray(start, start + v.byteLength)
  })
  return { json, accessors: json.accessors, meshes: json.meshes, views: json.bufferViews, parts, buffer }
}

type Model = ReturnType<typeof unpack>

// A shared accessor may drive another primitive, image or animation. Only rewrite private geometry streams.
function sharedStreams(model: Model): Set<number> {
  const reserved = new Set<number>(), seen = new Set<number>()
  const visit = (view: number | undefined) => {
    if (view === undefined) return
    if (seen.has(view)) reserved.add(view)
    seen.add(view)
  }
  for (const mesh of model.meshes) for (const p of mesh.primitives) {
    for (const i of Object.values(p.attributes)) visit(model.accessors[i]?.bufferView)
    if (p.indices !== undefined) visit(model.accessors[p.indices]?.bufferView)
  }
  for (const image of model.json.images ?? []) visit(image.bufferView)
  for (const clip of model.json.animations ?? []) for (const sampler of clip.samplers) {
    visit(model.accessors[sampler.input]?.bufferView)
    visit(model.accessors[sampler.output]?.bufferView)
  }
  const accessorViews = new Set<number>()
  for (const a of model.accessors) if (a.bufferView !== undefined) {
    if (accessorViews.has(a.bufferView)) reserved.add(a.bufferView)
    accessorViews.add(a.bufferView)
  }
  return reserved
}

function packed(model: Model, a: GLTFAccessor, size: number, reserved: Set<number>) {
  const index = a.bufferView
  if (index === undefined || reserved.has(index)) return
  const part = model.parts[index], view = model.views[index]
  const offset = a.byteOffset ?? 0, stride = view?.byteStride ?? size
  if (!part || !Number.isSafeInteger(a.count) || a.count <= 0 || !Number.isSafeInteger(offset) || offset < 0 ||
      !Number.isSafeInteger(stride) || stride < size || offset + (a.count - 1) * stride + size > part.byteLength) {
    throw Error('Invalid GLB geometry accessor.')
  }
  if (offset !== 0 || stride !== size || part.byteLength > align4(a.count * size)) return
  return part
}

function attribute(model: Model, id: number, reserved: Set<number>) {
  const a = model.accessors[id]
  if (!a) throw Error('Missing vertex accessor.')
  const width = VECTOR_SIZE[a.type]
  if (!width || a.componentType !== 5126) return
  const data = packed(model, a, width * 4, reserved)
  if (!data || data.byteOffset % 4 !== 0) return
  const values = new Float32Array(data.buffer, data.byteOffset, a.count * width)
  if (!values.every(Number.isFinite)) throw Error('Mesh vertices must be finite.')
  return { a, width, values }
}

type Attribute = NonNullable<ReturnType<typeof attribute>>

function compact(model: Model, { a, width, values }: Attribute, remap: Uint32Array, count: number) {
  const data = new Float32Array(count * width)
  const min: number[] = Array(width).fill(Infinity), max: number[] = Array(width).fill(-Infinity)
  for (let i = 0; i < remap.length; i++) {
    const j = remap[i]
    if (j === 0xffffffff) continue
    for (let c = 0; c < width; c++) {
      const value = values[i * width + c]
      data[j * width + c] = value
      min[c] = Math.min(min[c], value)
      max[c] = Math.max(max[c], value)
    }
  }
  a.count = count
  if (a.min) a.min = min
  if (a.max) a.max = max
  model.parts[a.bufferView!] = new Uint8Array(data.buffer)
}

function repack(model: Model) {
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

function colliderMeshes(model: Model): Set<number> {
  const meshes = new Set<number>()
  const nodes = model.json.nodes ?? []
  const pending = nodes.flatMap((n, i) => /_collider/i.test(String(n.name ?? '')) ? [i] : [])
  const visited = new Set<number>()
  while (pending.length) {
    const id = pending.pop()!
    if (visited.has(id)) continue
    visited.add(id)
    const node = nodes[id]
    if (node.mesh !== undefined) meshes.add(node.mesh)
    for (const child of node.children ?? []) pending.push(child)
  }
  return meshes
}

function reducePrimitive(model: Model, ids: Record<string, number>, index: GLTFAccessor, target: number, reserved: Set<number>) {
  const Index = INDEX_ARRAYS[index.componentType as keyof typeof INDEX_ARRAYS]
  if (!Index || index.type !== 'SCALAR') throw Error('Invalid triangle indices.')
  const data = packed(model, index, Index.BYTES_PER_ELEMENT, reserved)
  if (!data || data.byteOffset % Index.BYTES_PER_ELEMENT !== 0) return

  const attributes = new Map<string, Attribute>()
  for (const [name, id] of Object.entries(ids)) {
    const stream = attribute(model, id, reserved)
    if (!stream) return
    attributes.set(name, stream)
  }
  const position = attributes.get('POSITION')
  if (!position || position.width !== 3 || [...attributes.values()].some(s => s.a.count !== position.a.count)) return
  const indices = Uint32Array.from(new Index(data.buffer, data.byteOffset, index.count))
  if (indices.some(i => i >= position.a.count)) throw Error('Geometry index lies outside its vertex buffer.')

  const shading = [...attributes].filter(([name]) => name !== 'POSITION')
  const weights = shading.flatMap(([name, stream]) => Array<number>(stream.width).fill(name === 'NORMAL' || name === 'TANGENT' ? 0.25 : 1))
  if (weights.length > 32) return
  const appearance = new Float32Array(position.a.count * weights.length)
  let offset = 0
  for (const [, { width, values }] of shading) {
    for (let i = 0; i < position.a.count; i++) {
      for (let j = 0; j < width; j++) appearance[i * weights.length + offset + j] = values[i * width + j]
    }
    offset += width
  }
  const [reduced, error] = weights.length
    ? MeshoptSimplifier.simplifyWithAttributes(indices, position.values, 3, appearance, weights.length, weights, null, target, RELATIVE_ERROR, ['LockBorder'])
    : MeshoptSimplifier.simplify(indices, position.values, 3, target, RELATIVE_ERROR, ['LockBorder'])
  if (!reduced.length || reduced.length >= index.count) return
  const removed = (index.count - reduced.length) / 3
  const [remap, vertices] = MeshoptSimplifier.compactMesh(reduced)
  for (const stream of attributes.values()) compact(model, stream, remap, vertices)
  model.parts[index.bufferView!] = new Uint8Array(new Index(reduced).buffer)
  index.count = reduced.length
  if (index.min) index.min = [0]
  if (index.max) index.max = [vertices - 1]
  return { removed, error }
}

export async function simplifyGeneratedGlb(bytes: Uint8Array, ratio: number) {
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio >= 1) throw Error('Mesh reduction ratio must be between 0 and 1.')
  const model = unpack(bytes)
  const reserved = sharedStreams(model)
  const colliders = colliderMeshes(model)
  if (!MeshoptSimplifier.supported) throw Error('This browser cannot run the mesh simplifier.')
  await MeshoptSimplifier.ready
  MeshoptSimplifier.useExperimentalFeatures = true
  let originalTriangles = 0, removed = 0, maxError = 0
  for (const [meshId, mesh] of model.meshes.entries()) for (const primitive of mesh.primitives) {
    const count = model.accessors[primitive.indices ?? primitive.attributes.POSITION]?.count
    const mode = primitive.mode ?? 4
    if (mode < 4) continue
    if (!Number.isSafeInteger(count) || count < 3) throw Error('Invalid triangle primitive.')
    if (mode === 5 || mode === 6) {
      originalTriangles += count - 2
      continue
    }
    if (mode !== 4 || count % 3 !== 0) throw Error('Invalid triangle primitive.')
    originalTriangles += count / 3
    const target = Math.max(1, Math.ceil(count / 3 * ratio)) * 3
    if (target >= count || primitive.indices === undefined || colliders.has(meshId) || /_collider/i.test(String(mesh.name ?? ''))) continue
    const result = reducePrimitive(model, primitive.attributes, model.accessors[primitive.indices], target, reserved)
    if (result) {
      removed += result.removed
      maxError = Math.max(maxError, result.error)
    }
  }
  return { bytes: removed ? repack(model) : bytes, originalTriangles, triangles: originalTriangles - removed, maxError }
}
