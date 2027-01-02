import type { GLTFAccessor } from '@dcl/gltf-validator-ts'
import { MeshoptSimplifier } from 'meshoptimizer/meshopt_simplifier.module.js'
import { MODEL_BUDGET } from '../../../contract/src/model-budget'
import { align4 } from './encode-glb'
import { unpack, repack, type Model } from './glb-parts'

const reduction = {
  craft: { error: 0.001, shadingWeight: 0.05 },
  repeat: { error: 0.005, shadingWeight: 0.05 },
  compact: { error: 0.009, shadingWeight: 0.025 }
}
const VECTOR_SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
const INDEX_ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array } as const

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
    for (const target of p.targets ?? []) for (const i of Object.values(target)) visit(model.accessors[i]?.bufferView)
    if (p.indices !== undefined) visit(model.accessors[p.indices]?.bufferView)
  }
  for (const skin of model.json.skins ?? []) {
    if (skin.inverseBindMatrices !== undefined) visit(model.accessors[skin.inverseBindMatrices]?.bufferView)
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

function protectedMeshes(model: Model): Set<number> {
  const meshes = new Set<number>()
  const nodes = model.json.nodes ?? []
  for (const node of nodes) if (node.skin !== undefined && node.mesh !== undefined) meshes.add(node.mesh)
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

function lockOutline(positions: Float32Array, indices: Uint32Array) {
  const locks = new Uint8Array(positions.length / 3)
  // Batched back faces hide open borders. Protect isolated triangles and two-triangle strips.
  const uses = new Uint8Array(locks.length)
  for (const i of indices) if (uses[i] < 3) uses[i]++
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2]
    if (uses[a] <= 2 && uses[b] <= 2 && uses[c] <= 2) locks[a] = locks[b] = locks[c] = 1
  }
  for (let axis = 0; axis < 3; axis++) {
    let min = axis, max = axis
    for (let i = axis + 3; i < positions.length; i += 3) {
      if (positions[i] < positions[min]) min = i
      if (positions[i] > positions[max]) max = i
    }
    locks[(min - axis) / 3] = locks[(max - axis) / 3] = 1
  }
  return locks
}

function reducePrimitive(model: Model, ids: Record<string, number>, index: GLTFAccessor, target: number, reserved: Set<number>, craft?: typeof reduction.craft) {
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
  const shadingWeight = craft?.shadingWeight ?? 0.25
  const weights = shading.flatMap(([name, stream]) => Array<number>(stream.width).fill(name === 'NORMAL' || name === 'TANGENT' ? shadingWeight : 1))
  if (weights.length > 32 || (craft && !weights.length)) return
  const appearance = new Float32Array(position.a.count * weights.length)
  let offset = 0
  for (const [, { width, values }] of shading) {
    for (let i = 0; i < position.a.count; i++) {
      for (let j = 0; j < width; j++) appearance[i * weights.length + offset + j] = values[i * width + j]
    }
    offset += width
  }
  const locks = craft ? lockOutline(position.values, indices) : null
  const tolerance = craft?.error ?? 0.01
  const [reduced, error] = weights.length
    ? MeshoptSimplifier.simplifyWithAttributes(indices, position.values, 3, appearance, weights.length, weights, locks, target, tolerance, ['LockBorder'])
    : MeshoptSimplifier.simplify(indices, position.values, 3, target, tolerance, ['LockBorder'])
  if (!reduced.length || reduced.length >= index.count) return
  const removed = (index.count - reduced.length) / 3
  function commit() {
    const [remap, vertices] = MeshoptSimplifier.compactMesh(reduced)
    for (const stream of attributes.values()) compact(model, stream, remap, vertices)
    model.parts[index.bufferView!] = new Uint8Array(new Index(reduced).buffer)
    index.count = reduced.length
    if (index.min) index.min = [0]
    if (index.max) index.max = [vertices - 1]
  }
  return { removed, error, commit }
}

type Reduction = NonNullable<ReturnType<typeof reducePrimitive>>

export async function simplifyGeneratedGlb(bytes: Uint8Array, request: number | keyof typeof reduction, limit?: number) {
  const craft = typeof request === 'number' ? undefined : reduction[request]
  const ratio = typeof request === 'number' ? request : 0.1
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio >= 1) throw Error('Mesh reduction ratio must be between 0 and 1.')
  const model = unpack(bytes, 'mesh')
  const { json } = model
  const deforms = json.skins?.length || model.meshes.some(m => m.primitives.some(p => p.targets?.length))
  if (model.accessors.some(a => a.sparse) || (!craft && deforms)) {
    throw Error('Mesh reduction supports rigid meshes and node animations. Skinning, morph targets and sparse accessors are unsupported.')
  }
  const reserved = sharedStreams(model)
  const protectedIds = protectedMeshes(model)
  if (!MeshoptSimplifier.supported) throw Error('This browser cannot run the mesh simplifier.')
  await MeshoptSimplifier.ready
  MeshoptSimplifier.useExperimentalFeatures = true
  const instances = new Map<number, number>()
  for (const { mesh } of json.nodes ?? []) {
    if (mesh !== undefined) instances.set(mesh, (instances.get(mesh) ?? 0) + 1)
  }
  let originalTriangles = 0, removed = 0, maxError = 0
  const flexible: { first: Reduction; left: number; copies: number; retry: (target: number) => Reduction | undefined }[] = []
  function apply(result: Reduction, copies: number) {
    result.commit()
    removed += result.removed * copies
    maxError = Math.max(maxError, result.error)
  }
  for (const [meshId, mesh] of model.meshes.entries()) for (const primitive of mesh.primitives) {
    const count = model.accessors[primitive.indices ?? primitive.attributes.POSITION]?.count
    const mode = primitive.mode ?? 4
    if (mode < 4) continue
    if (!Number.isSafeInteger(count) || count < 3) throw Error('Invalid triangle primitive.')
    const copies = instances.get(meshId) ?? 1
    if (mode === 5 || mode === 6) {
      originalTriangles += (count - 2) * copies
      continue
    }
    if (mode !== 4 || count % 3 !== 0) throw Error('Invalid triangle primitive.')
    originalTriangles += count / 3 * copies
    const requested = Math.max(1, Math.ceil(count / 3 * ratio))
    const target = craft ? Math.min(requested, MODEL_BUDGET.triangles) : requested
    if (target * 3 >= count || primitive.indices === undefined || protectedIds.has(meshId) || /_collider/i.test(String(mesh.name ?? ''))) continue
    if (primitive.targets?.length || primitive.attributes.JOINTS_0 !== undefined || primitive.attributes.WEIGHTS_0 !== undefined) continue
    const index = model.accessors[primitive.indices]
    const retry = (goal: number) => reducePrimitive(model, primitive.attributes, index, goal * 3, reserved, craft)
    const first = retry(target)
    if (!first) continue
    const left = count / 3 - first.removed
    if (limit !== undefined && left <= target && left > 1) flexible.push({ first, left, copies, retry })
    else apply(first, copies)
  }

  // Share any shortfall across parts that reached their target. Retry from the original, saving the lowest-error parts for last.
  let excess = originalTriangles - removed - (limit ?? Infinity)
  let remaining = 0
  for (const { first, left, copies } of flexible) {
    remaining += left * copies
    excess -= first.removed * copies
  }
  if (excess > 0) flexible.sort((a, b) => b.first.error - a.first.error)
  for (const { first, left, copies, retry } of flexible) {
    const next = excess > 0 ? retry(Math.max(1, left - Math.ceil(excess * left / remaining))) : undefined
    const best = next && next.removed > first.removed ? next : first
    excess -= (best.removed - first.removed) * copies
    remaining -= left * copies
    apply(best, copies)
  }
  return { bytes: removed ? repack(model) : bytes, originalTriangles, triangles: originalTriangles - removed, maxError }
}
