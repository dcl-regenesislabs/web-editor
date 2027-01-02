import type { GLTFAccessor } from '@dcl/gltf-validator-ts'
import { align4 } from './encode-glb'
import { unpack, repack, type Model } from './glb-parts'

const VECTOR_SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }
const INDEX_ARRAYS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array } as const

// A shared accessor may drive another primitive, image or animation. Only rewrite private geometry streams.
export function sharedStreams(model: Model): Set<number> {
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

export function compact(model: Model, { a, width, values }: Attribute, remap: Uint32Array, count: number) {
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

export function protectedMeshes(model: Model): Set<number> {
  const meshes = new Set<number>()
  for (const [id, mesh] of model.meshes.entries()) if (/_collider/i.test(String(mesh.name ?? ''))) meshes.add(id)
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

export function readPrimitive(model: Model, ids: Record<string, number>, index: GLTFAccessor, reserved: Set<number>) {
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
  return { Index, attributes, position, indices }
}

// A collision can miss a duplicate, but only identical attributes may share a vertex.
function exactVertices(attributes: Map<string, Attribute>, count: number) {
  const streams = [...attributes.values()].map(({ values, width }) => ({
    words: new Uint32Array(values.buffer, values.byteOffset, values.length), width
  }))
  function identical(a: number, b: number) {
    for (const { words, width } of streams) {
      for (let k = 0; k < width; k++) if (words[a * width + k] !== words[b * width + k]) return false
    }
    return true
  }
  const table = new Int32Array(2 * count + 1).fill(-1)
  const remap = new Uint32Array(count)
  let vertices = 0
  for (let i = 0; i < count; i++) {
    let hash = 0
    for (const { words, width } of streams) {
      for (let k = 0; k < width; k++) hash = Math.imul(hash ^ words[i * width + k], 16777619)
    }
    const start = ((hash ^ (hash >>> 16)) >>> 0) % table.length
    remap[i] = vertices
    for (let probe = 0; probe < 4; probe++) {
      const slot = (start + probe) % table.length
      const other = table[slot]
      if (other < 0) {
        table[slot] = i
        break
      }
      if (identical(i, other)) {
        remap[i] = remap[other]
        break
      }
    }
    if (remap[i] === vertices) vertices++
  }
  return { remap, vertices }
}

export function packGeneratedVertices(bytes: Uint8Array) {
  const model = unpack(bytes, 'pack')
  if (model.accessors.some(a => a.sparse)) return bytes
  const reserved = sharedStreams(model)
  const protectedIds = protectedMeshes(model)
  let changed = false
  for (const [id, mesh] of model.meshes.entries()) {
    if (protectedIds.has(id)) continue
    for (const p of mesh.primitives) {
      if ((p.mode ?? 4) !== 4 || p.indices === undefined || p.targets?.length || p.attributes.NORMAL === undefined ||
          p.attributes.JOINTS_0 !== undefined || p.attributes.WEIGHTS_0 !== undefined) continue
      const material = p.material === undefined ? undefined : model.json.materials?.[p.material]
      if (material?.normalTexture && p.attributes.TANGENT === undefined) continue
      const index = model.accessors[p.indices]
      const data = readPrimitive(model, p.attributes, index, reserved)
      if (!data) continue
      const { position, attributes, indices, Index } = data
      const { remap, vertices } = exactVertices(attributes, position.a.count)
      if (vertices === position.a.count) continue
      for (const stream of attributes.values()) compact(model, stream, remap, vertices)
      const narrow = Index === Uint32Array && vertices < 65535
      const packed = narrow ? new Uint16Array(indices.length) : new Index(indices.length)
      let min = Infinity, max = 0
      for (let i = 0; i < indices.length; i++) {
        const vertex = remap[indices[i]]
        packed[i] = vertex
        min = Math.min(min, vertex)
        max = Math.max(max, vertex)
      }
      model.parts[index.bufferView!] = new Uint8Array(packed.buffer)
      if (narrow) index.componentType = 5123
      if (index.min) index.min = [min]
      if (index.max) index.max = [max]
      changed = true
    }
  }
  return changed ? repack(model) : bytes
}
