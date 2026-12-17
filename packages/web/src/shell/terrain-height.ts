import { object } from '@dcl-editor/contract'
import { cardTerrain } from '@ui/actions/terrain-ground'
import { accessor, row, type Accessor } from '@ui/gltf-accessor'
import { binChunk, gltfDocument } from '@ui/model-info'
import { log } from '@ui/log'

type Point = { x: number; y: number; z: number }

function triangle(p: Accessor, a: number, b: number, c: number, x: number, z: number) {
  if (Math.max(a, b, c) >= p.count) return
  const cx = p.read(c, 0), cz = p.read(c, 2)
  const ax = p.read(a, 0) - cx, az = p.read(a, 2) - cz
  const bx = p.read(b, 0) - cx, bz = p.read(b, 2) - cz
  const det = ax * bz - az * bx
  if (Math.abs(det) < 1e-9) return
  const u = ((x - cx) * bz - (z - cz) * bx) / det
  const v = (ax * (z - cz) - az * (x - cx)) / det
  if (Math.min(u, v, 1 - u - v) < -1e-6) return
  return u * p.read(a, 1) + v * p.read(b, 1) + (1 - u - v) * p.read(c, 1)
}

function surfaces(bytes: Uint8Array) {
  const model = gltfDocument(bytes)
  const bin = binChunk(bytes)
  const meshes: Array<{ positions: Accessor; indices?: Accessor; count: number }> = []
  if (!bin.length || !Array.isArray(model.nodes)) return
  let remaining = 600000
  for (const node of model.nodes) {
    if (!object(node) || node.matrix || node.rotation || node.translation || node.scale || node.skin !== undefined) return
    if (typeof node.name !== 'string' || !/^Terrain (ground|path|rock|shore)$/.test(node.name)) continue
    const parts = row(model.meshes, node.mesh)?.primitives
    if (!Array.isArray(parts)) return
    for (const part of parts) {
      if (!object(part) || (part.mode ?? 4) !== 4 || !object(part.attributes)) return
      const positions = accessor(model, bin, part.attributes.POSITION, 'VEC3')
      const indices = accessor(model, bin, part.indices, 'SCALAR')
      if (!positions || (part.indices !== undefined && !indices)) return
      const count = indices?.count ?? positions.count
      remaining -= count
      if (remaining < 0 || count % 3 !== 0) return
      meshes.push({ positions, indices, count })
    }
  }
  if (!meshes.length) return
  return ({ x, z }: Point) => {
    let ground = -Infinity
    for (const { positions, indices, count } of meshes) {
      const index = (i: number) => indices ? indices.read(i, 0) : i
      for (let i = 0; i < count; i += 3) {
        // Studio export mirrors X for the glTF coordinate system.
        const y = triangle(positions, index(i), index(i + 1), index(i + 2), -x, z)
        if (y !== undefined && Number.isFinite(y)) ground = Math.max(ground, y)
      }
    }
    return Number.isFinite(ground) ? ground : undefined
  }
}

export function terrainHeight(files: ReadonlyMap<string, Uint8Array>, components: unknown, options?: { includeCard: boolean }) {
  const source = files.get('models/src/terrain.js')
  if (!source || !Array.isArray(components)) return
  const generated = new TextDecoder().decode(source.subarray(0, 64)).startsWith('const ground=addons.terrain(JSON.parse(')
  if (!generated && !(options?.includeCard && cardTerrain(new TextDecoder().decode(source)))) return
  const records = (name: string) => {
    const part: unknown = components.find(c => object(c) && c.name === 'core::' + name)
    return object(part) && object(part.data) ? part.data : {}
  }
  for (const [id, model] of Object.entries(records('GltfContainer'))) {
    if (!object(model) || !object(model.json) || model.json.visibleMeshesCollisionMask === 0) continue
    const src = model.json.src
    if (typeof src !== 'string' || !/^models\/terrain-[a-f0-9]+\.glb$/i.test(src)) continue
    const entry = records('Transform')[id]
    if (!object(entry) || !object(entry.json) || entry.json.parent) return
    const { position, rotation, scale } = entry.json
    if (position && (!object(position) || position.x || position.y || position.z)) return
    if (rotation && (!object(rotation) || rotation.x || rotation.y || rotation.z || rotation.w !== 1)) return
    if (scale && (!object(scale) || scale.x !== 1 || scale.y !== 1 || scale.z !== 1)) return
    const bytes = files.get(src)
    if (!bytes) return
    try {
      return surfaces(bytes)
    } catch (error) {
      log.warn('terrain surface unreadable, spawn keeps its height', src, error)
      return
    }
  }
}
