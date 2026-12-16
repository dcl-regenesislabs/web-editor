import * as T from 'three'
import { boxProjectUVs } from './library-glb'

export function varies(track: T.KeyframeTrack) {
  const n = track.getValueSize(),
    v = track.values
  const rotation = track instanceof T.QuaternionKeyframeTrack
  if (!n || !Number.isInteger(n)) return false
  for (let i = n; i < v.length; i += n) {
    let same = true,
      opposite = rotation
    for (let j = 0; j < n; j++) {
      same &&= Math.abs(v[i + j] - v[j]) < 1e-6
      opposite &&= Math.abs(v[i + j] + v[j]) < 1e-6
    }
    if (!same && !opposite) return true
  }
  return false
}

function surface(node: T.Mesh, map: T.Texture, samples: number) {
  const geo: T.BufferGeometry = node.geometry
  const uv = geo.getAttribute(map.channel ? 'uv' + map.channel : 'uv')
  const p = geo.getAttribute('position')
  if (!p || !uv || uv.count !== p.count) return 'missing'
  if (map.matrixAutoUpdate) map.updateMatrix()
  const pixels = new T.Vector2(map.image?.width || 1, map.image?.height || 1)
  const index = geo.index
  const n = Math.floor((index?.count ?? p.count) / 3)
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3()
  const u = new T.Vector2(),
    v = new T.Vector2(),
    w = new T.Vector2()
  const vertex = (i: number, x: T.Vector3, t: T.Vector2) => {
    const j = index ? index.getX(i) : i
    x.fromBufferAttribute(p, j).applyMatrix4(node.matrixWorld)
    t.set(uv.getX(j), uv.getY(j)).applyMatrix3(map.matrix).multiply(pixels)
  }
  let area = 0,
    bad = 0
  for (let i = 0; i < n; i += Math.max(1, Math.ceil(n / samples))) {
    vertex(i * 3, a, u)
    vertex(i * 3 + 1, b, v)
    vertex(i * 3 + 2, c, w)
    b.sub(a)
    c.sub(a)
    v.sub(u)
    w.sub(u)
    if (!v.lengthSq() && !w.lengthSq() && geo.userData.keepUVs) continue
    const det = a.crossVectors(b, c).length()
    if (det < 1e-12) continue
    area += det
    // For principal stretches r and s the normalized trace equals r/s + s/r.
    const trace = b.lengthSq() * w.lengthSq() + c.lengthSq() * v.lengthSq() - 2 * b.dot(c) * v.dot(w)
    const product = det * Math.abs(v.cross(w))
    if (!product || trace > (12 + 1 / 12) * product) bad += det
  }
  if (area && bad > area * 0.25) return 'stretch'
}

export function geometryAudit(root: T.Object3D, clips: T.AnimationClip[]) {
  let remaining = 8192,
    missing = 0,
    stretched = 0
  const messages: string[] = []
  root.updateMatrixWorld(true)
  root.traverse((node) => {
    if (!(node instanceof T.Mesh) || Array.isArray(node.material) || remaining <= 0) return
    const map = node.material.map ?? node.material.normalMap ?? node.material.roughnessMap
    if (!(map instanceof T.Texture)) return
    const count = Math.min(
      remaining,
      128,
      Math.ceil((node.geometry.index?.count ?? node.geometry.getAttribute('position')?.count ?? 0) / 3)
    )
    if (!count) return
    remaining -= count
    const issue = surface(node, map, count)
    if (issue === 'missing') missing++
    if (issue === 'stretch') stretched++
  })
  if (missing) messages.push('Missing or incomplete texture coordinates on ' + missing + ' sampled meshes.')
  if (stretched)
    messages.push('Possible stretched or collapsed UVs on ' + stretched + ' sampled meshes. Check against the preview.')
  const still = clips.filter((c) => !c.tracks.some(varies)).length
  if (still) messages.push(still + ' clips have no changing keyframes. Check whether a static pose was intended.')
  return messages
}

export function supplyMissingUVs(root: T.Object3D): string[] {
  let repaired = 0
  const copies = new Map<T.BufferGeometry, T.BufferGeometry>()
  root.traverse((mesh) => {
    if (!(mesh instanceof T.Mesh)) return
    const original: T.BufferGeometry = mesh.geometry
    const position = original.getAttribute('position')
    if (!position || original.getAttribute('uv')?.count === position.count) return
    const materials: T.Material[] = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    if (!materials.some((m) => Object.values(m).some((value) => value instanceof T.Texture && !value.channel))) return
    if (original.userData.keepUVs) throw Error('Preserved texture mapping needs complete UV coordinates.')
    let mapped = copies.get(original)
    if (!mapped) {
      const bounds = new T.Box3()
      const point = new T.Vector3()
      for (let i = 0; i < position.count; i++) bounds.expandByPoint(point.fromBufferAttribute(position, i))
      const center = bounds.getCenter(new T.Vector3())
      const span = bounds.getSize(new T.Vector3())
      const scale = Math.max(span.x, span.y, span.z, 1e-6)
      mapped = boxProjectUVs(original, new T.Matrix4().setPosition(center.negate()), scale)
      const uv = mapped.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + 0.5, uv.getY(i) + 0.5)
      mapped.deleteAttribute('tangent')
      if (!mapped.getAttribute('normal')) mapped.computeVertexNormals()
      copies.set(original, mapped)
    }
    mesh.geometry = mapped
    repaired++
  })
  return repaired
    ? [`Projected missing texture coordinates on ${repaired} meshes. Check the seams in the preview.`]
    : []
}
