import * as T from 'three'
import type { WorkSurface } from './protocol'
import { rampOpenings } from './craft-ramp'
import { boxProjectUVs } from './library-glb'
import { paintedSheets } from './craft-soft'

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

function blockedOpening(root: T.Object3D, frame: T.Object3D) {
  const boxes = rampOpenings.get(frame)
  if (!boxes) return
  const inverse = frame.matrixWorld.clone().invert()
  const transform = new T.Matrix4(),
    bounds = new T.Box3(),
    triangle = new T.Triangle()
  let blocked: 'foot' | 'landing' | undefined
  let budget = 24000
  root.traverseVisible((node) => {
    if (blocked || budget <= 0 || !(node instanceof T.Mesh) || node instanceof T.InstancedMesh || node instanceof T.SkinnedMesh) return
    const geometry: T.BufferGeometry = node.geometry
    const p = geometry.getAttribute('position')
    if (!p) return
    transform.multiplyMatrices(inverse, node.matrixWorld)
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    if (!geometry.boundingBox) return
    bounds.copy(geometry.boundingBox).applyMatrix4(transform)
    if (!bounds.intersectsBox(boxes.foot) && !bounds.intersectsBox(boxes.landing)) return
    const index = geometry.index
    const n = index?.count ?? p.count
    const vertex = (v: T.Vector3, i: number) =>
      v.fromBufferAttribute(p, index ? index.getX(i) : i).applyMatrix4(transform)
    for (let i = 0; i + 2 < n && budget > 0; i += 3, budget--) {
      vertex(triangle.a, i)
      vertex(triangle.b, i + 1)
      vertex(triangle.c, i + 2)
      if (boxes.foot.intersectsTriangle(triangle)) blocked = 'foot'
      else if (boxes.landing.intersectsTriangle(triangle)) blocked = 'landing'
      if (blocked) return
    }
  })
  return blocked
}

function aisleLight(root: T.Object3D) {
  const bulbs: T.Vector3[] = []
  const box = new T.Box3(), size = new T.Vector3()
  function measure(mesh: T.Mesh) {
    const geo: T.BufferGeometry = mesh.geometry
    if (!geo.boundingBox) geo.computeBoundingBox()
    if (!geo.boundingBox) return false
    box.copy(geo.boundingBox).applyMatrix4(mesh.matrixWorld).getSize(size)
    return true
  }
  root.traverseVisible(node => {
    if (bulbs.length >= 64 || !(node instanceof T.Mesh) || node instanceof T.InstancedMesh) return
    const m = node.material
    if (!(m instanceof T.MeshStandardMaterial) || !m.visible || m.emissiveIntensity <= 0 || !m.emissive.getHex()) return
    if (!measure(node) || Math.min(size.x, size.z, size.y) < 0.24 || Math.max(size.x, size.z, size.y) > 1.2) return
    bulbs.push(box.getCenter(new T.Vector3()))
  })
  if (bulbs.length < 3) return
  const floor = new T.Box3()
  root.traverseVisible(node => {
    if (!(node instanceof T.Mesh) || node instanceof T.InstancedMesh || !measure(node)) return
    if (size.x >= 4 && size.z >= 4 && size.y < 0.4 &&
        (floor.isEmpty() || box.max.y < floor.max.y)) floor.copy(box)
  })
  if (floor.isEmpty()) return
  const center = floor.getCenter(new T.Vector3())
  for (const across of ['x', 'z'] as const) {
    const along = across === 'x' ? 'z' : 'x'
    for (const light of bulbs) {
      const h = light.y - floor.max.y
      if (h < 1.9 || h > 3.1 || Math.abs(light[across] - center[across]) > 0.55) continue
      if (Math.min(Math.abs(light[along] - floor.min[along]), Math.abs(light[along] - floor.max[along])) > 1) continue
      const flanked = [-1, 1].every(side => bulbs.some(b =>
        Math.abs(b.y - light.y) < 0.4 && Math.abs(b[along] - light[along]) < 0.35 && side * (b[across] - light[across]) > 1
      ))
      if (flanked) return across.toUpperCase()
    }
  }
}

// Sample on a transform-only copy so the export keeps the exact authored rest pose.
function sampleStroke(root: T.Object3D, clip: T.AnimationClip) {
  if (!(clip.duration > 0) || clip.tracks.length > 64) return
  const moving = new Set<T.Object3D>()
  for (const track of clip.tracks) {
    if (!/\.(position|quaternion|scale)$/.test(track.name)) return
    const target = T.PropertyBinding.findNode(root, T.PropertyBinding.parseTrackName(track.name).nodeName)
    if (!(target instanceof T.Object3D)) return
    if (varies(track)) moving.add(target)
  }
  if (!moving.size) return
  const nodes = new Map<T.Object3D, T.Object3D>()
  const parts: { node: T.Object3D; box: T.Box3 }[] = []
  let budget = 60000
  root.traverseVisible(source => {
    if (nodes.size >= 256 || budget < 0) return
    const node = new T.Object3D()
    node.uuid = source.uuid
    node.name = source.name
    node.position.copy(source.position)
    node.quaternion.copy(source.quaternion)
    node.scale.copy(source.scale)
    nodes.set(source, node)
    if (source.parent) {
      nodes.get(source.parent)?.add(node)
      if (moving.has(source.parent)) moving.add(source)
    }
    if (!moving.has(source) || !(source instanceof T.Mesh)) return
    const geo: T.BufferGeometry = source.geometry
    budget -= geo.getAttribute('position')?.count ?? 0
    if (source instanceof T.SkinnedMesh || source instanceof T.InstancedMesh || geo.morphAttributes.position) budget = -1
    if (budget < 0) return
    if (!geo.boundingBox) geo.computeBoundingBox()
    if (geo.boundingBox) parts.push({ node, box: geo.boundingBox })
  })
  const model = nodes.get(root)
  if (!model || budget < 0 || nodes.size >= 256 || !parts.length || [...moving].some(n => !nodes.has(n))) return
  const mixer = new T.AnimationMixer(model)
  mixer.clipAction(clip).setLoop(T.LoopOnce, 1).play().clampWhenFinished = true
  const swept = new T.Box3(), sample = new T.Box3()
  for (let i = 0; i <= 16; i++) {
    mixer.setTime(i * clip.duration / 16)
    model.updateMatrixWorld()
    for (const part of parts) swept.union(sample.copy(part.box).applyMatrix4(part.node.matrixWorld))
  }
  return { moving, gap: Math.max(swept.min.x, swept.min.z, -swept.max.x, -swept.max.z) }
}

function supportHeight(root: T.Object3D, height: number, moving?: Set<T.Object3D>) {
  const meshes: T.Mesh[] = []
  let budget = 60000
  root.traverseVisible(node => {
    if (budget < 0 || moving?.has(node) || !(node instanceof T.Mesh) || node instanceof T.SkinnedMesh || node instanceof T.InstancedMesh) return
    const geo: T.BufferGeometry = node.geometry
    budget -= (geo.index?.count ?? geo.getAttribute('position')?.count ?? 0) / 3
    meshes.push(node)
  })
  if (budget < 0) return
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0, -1, 0), 0, height + 0.25)
  const samples: number[] = []
  for (const [x, z] of [[0, 0], [-0.08, 0], [0.08, 0], [0, -0.08], [0, 0.08]]) {
    ray.ray.origin.set(x, height + 0.25, z)
    const hit = ray.intersectObjects(meshes, false)[0]
    if (hit) samples.push(hit.point.y)
  }
  return samples.find(y => samples.filter(h => Math.abs(h - y) < 0.015).length >= 3)
}

export function geometryAudit(root: T.Object3D, clips: T.AnimationClip[], station?: WorkSurface) {
  let remaining = 8192,
    missing = 0,
    stretched = 0
  const messages: string[] = []
  root.updateMatrixWorld(true)
  const action = station?.workClip && clips.find(c => c.name === station.workClip)
  const stroke = action ? sampleStroke(root, action) : undefined
  const itemHeight = station?.itemHeight
  if (itemHeight !== undefined && Number.isFinite(itemHeight) && itemHeight > 0) {
    const y = supportHeight(root, itemHeight, stroke?.moving)
    if (y !== undefined && (itemHeight - y > 0.08 || y - itemHeight > 0.035)) {
      messages.push('The center work surface is at ' + y.toFixed(3) + ' m, but the item appears at ' +
        itemHeight.toFixed(3) + ' m. Check for a floating or buried item. Align the support and tool stroke just below the item.')
    }
  }
  if (stroke && stroke.gap > 0.22) messages.push(
    'During ' + station?.workClip + ' the sampled moving parts stay at least ' + stroke.gap.toFixed(2) +
    ' m to one side of the item. For direct contact, move the stroke over local x=0, z=0.'
  )
  const axis = aisleLight(root)
  if (axis) messages.push(
    'Low glowing row along ' + axis + ' near the floor edge. Check for glare in the center aisle. ' +
    'For a central entrance, split the row into pairs to the sides, including their supports.'
  )
  const moving = new Set<string>()
  for (const clip of clips) {
    for (const track of clip.tracks) {
      if (track.name.endsWith('.quaternion') && varies(track)) moving.add(T.PropertyBinding.parseTrackName(track.name).nodeName)
    }
  }
  const rods = new Set<T.Object3D>()
  let ramps = 0
  root.traverse((node) => {
    if (ramps < 4 && rampOpenings.has(node)) {
      const issue = blockedOpening(root, node)
      if (issue)
        messages.push(
          'Geometry crosses ramp ' +
            (ramps + 1) +
            ' ' +
            issue +
            '. Leave an opening through railings and move obstructions out of the walking lane.'
        )
      ramps++
    }
    if (!(node instanceof T.Mesh)) return
    if (node.parent && node.geometry instanceof T.CylinderGeometry && moving.has(node.parent.name)) {
      const { height, radiusBottom, radiusTop } = node.geometry.parameters
      if (height > 3 * Math.max(radiusBottom, radiusTop)) rods.add(node.parent)
    }
    if (Array.isArray(node.material) || remaining <= 0) return
    const map = node.material.map ?? node.material.normalMap ?? node.material.roughnessMap
    if (!(map instanceof T.Texture) || paintedSheets.has(map)) return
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
  const chains = [...rods].filter(pivot => pivot.parent && rods.has(pivot.parent))
  if (chains.length >= 2) messages.push(
    'Repeated animated joints use plain cylinders. For organic figures check the silhouette and use segment in place of limb rods. Keep intentional mechanical links.'
  )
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
