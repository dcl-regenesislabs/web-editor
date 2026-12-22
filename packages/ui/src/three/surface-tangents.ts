import * as T from 'three'
import type { ModelDetail } from './protocol'

export function supplySurfaceTangents(root: T.Object3D, detail?: ModelDetail): void {
  if (detail !== 'high') return
  const candidates = new Set<T.BufferGeometry>()
  const incompatible = new Set<T.BufferGeometry>()
  root.traverseVisible(node => {
    if (!(node instanceof T.Mesh)) return
    const geo: T.BufferGeometry = node.geometry
    if (geo.hasAttribute('tangent') || Object.keys(geo.morphAttributes).length) return
    const materials: T.Material[] = Array.isArray(node.material) ? node.material : [node.material]
    // computeTangents uses UV0 for every mesh sharing this geometry.
    for (const material of materials) {
      if (!(material instanceof T.MeshStandardMaterial) || !material.normalMap) continue
      if (material.normalMap.channel === 0 && material.normalMapType === T.TangentSpaceNormalMap) candidates.add(geo)
      else incompatible.add(geo)
    }
  })
  for (const geo of candidates) {
    if (incompatible.has(geo)) continue
    const { position, normal, uv } = geo.attributes
    if (position?.itemSize !== 3 || normal?.itemSize !== 3 || uv?.itemSize !== 2 ||
        normal.count !== position.count || uv.count !== position.count || (geo.index?.count ?? position.count) % 3) continue
    computeSurfaceTangents(geo)
  }
}

export function computeSurfaceTangents(geo: T.BufferGeometry) {
  if (!geo.index) geo.setIndex(Array.from({ length: geo.getAttribute('position').count }, (_, i) => i))
  geo.computeTangents()
  completeTangents(geo.getAttribute('tangent'), geo.getAttribute('normal'))
}

export function completeTangents(
  tangents: T.BufferAttribute | T.InterleavedBufferAttribute,
  normals: T.BufferAttribute | T.InterleavedBufferAttribute
) {
  // Sphere poles and zero-area UVs have no tangent. glTF still requires a signed unit vector.
  const n = new T.Vector3(),
    v = new T.Vector3()
  for (let i = 0; i < tangents.count; i++) {
    v.fromBufferAttribute(tangents, i)
    if (Math.abs(v.lengthSq() - 1) < 1e-5 && Math.abs(tangents.getW(i)) === 1) continue
    n.fromBufferAttribute(normals, i)
    if (Math.abs(n.y) < 0.95) v.set(0, 1, 0)
    else v.set(1, 0, 0)
    v.cross(n).normalize()
    if (!v.lengthSq()) v.set(1, 0, 0)
    tangents.setXYZW(i, v.x, v.y, v.z, 1)
  }
}
