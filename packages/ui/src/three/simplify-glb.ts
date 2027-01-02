import type { GLTFAccessor } from '@dcl/gltf-validator-ts'
import { MeshoptSimplifier } from 'meshoptimizer/meshopt_simplifier.module.js'
import { unpack, repack, type Model } from './glb-parts'
import { compact, protectedMeshes, readPrimitive, sharedStreams } from './glb-vertices'

const RELATIVE_ERROR = 0.01

function reducePrimitive(model: Model, ids: Record<string, number>, index: GLTFAccessor, target: number, reserved: Set<number>) {
  const data = readPrimitive(model, ids, index, reserved)
  if (!data) return
  const { attributes, position, indices, Index } = data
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

export async function simplifyGeneratedGlb(bytes: Uint8Array, ratio: number, limit?: number) {
  if (!Number.isFinite(ratio) || ratio <= 0 || ratio >= 1) throw Error('Mesh reduction ratio must be between 0 and 1.')
  const model = unpack(bytes, 'mesh')
  const { json } = model
  if (json.skins?.length || model.accessors.some(a => a.sparse) || model.meshes.some(m => m.primitives.some(p => p.targets?.length))) {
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
    const target = Math.max(1, Math.ceil(count / 3 * ratio))
    if (target * 3 >= count || primitive.indices === undefined || protectedIds.has(meshId)) continue
    const index = model.accessors[primitive.indices]
    const retry = (goal: number) => reducePrimitive(model, primitive.attributes, index, goal * 3, reserved)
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
