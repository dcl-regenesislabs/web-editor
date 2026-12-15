import * as T from 'three'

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
