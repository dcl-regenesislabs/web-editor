// What the build worker does to a script's model before export; pure, so it is tested without a worker.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { pascal } from './materials'
import { HIGH_DETAIL_CANVAS_SIZE, MODEL_LIMITS } from '../../../contract/src/model-budget'
import { HIGH_DETAIL_PIXELS, modelLimits, modelVertexLimit, type ModelDetail } from './protocol'

const powerOfTwo = (n: number): boolean => Number.isInteger(n) && n >= 1 && (n & (n - 1)) === 0

export function checkCanvasSize(width: number, height: number, detail?: ModelDetail): void {
  const max = detail === 'high' ? HIGH_DETAIL_CANVAS_SIZE : MODEL_LIMITS.largestTexture
  if (width <= max && height <= max && powerOfTwo(width) && powerOfTwo(height)) return
  throw new Error(`addons.canvas(${String(width)}, ${String(height)}): each side must be a power of two up to ${max}. Pick those sizes and draw to fit them.`)
}

export function modelCanvas(detail?: ModelDetail) {
  let pixels = 0
  const pending: OffscreenCanvas[] = []
  function create(width: number, height: number) {
    if (![width, height].every(n => Number.isInteger(n) && n > 0)) throw Error('Use positive whole pixel dimensions for addons.canvas.')
    const w = THREE.MathUtils.ceilPowerOfTwo(width), h = THREE.MathUtils.ceilPowerOfTwo(height)
    checkCanvasSize(w, h, detail)
    pixels += w * h
    if (pixels > HIGH_DETAIL_PIXELS) throw Error('Custom canvases exceed 32 megapixels in total.')
    const canvas = new OffscreenCanvas(width, height)
    if (width !== w || height !== h) pending.push(canvas)
    return canvas
  }
  function finish() {
    // Resize only after drawing so normalized UVs still cover the whole illustration.
    for (const canvas of pending) {
      const ctx = canvas.getContext('2d')
      if (!ctx) throw Error('Expected a 2D model canvas.')
      const bitmap = canvas.transferToImageBitmap()
      try {
        canvas.width = THREE.MathUtils.ceilPowerOfTwo(bitmap.width)
        canvas.height = THREE.MathUtils.ceilPowerOfTwo(bitmap.height)
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      } finally {
        bitmap.close()
      }
    }
  }
  return { create, finish }
}

const attributeList = (geometry: THREE.BufferGeometry): string => Object.keys(geometry.attributes).sort().join(', ')
const layout = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): string =>
  `${a.itemSize}:${String(a.normalized)}:${a.array.constructor.name}`

function mergeFailure(parts: THREE.BufferGeometry[]): string {
  const first = parts[0]
  for (let i = 1; i < parts.length; i++) {
    if (attributeList(parts[i]) !== attributeList(first)) {
      return `parts have different attributes (part 0: ${attributeList(first)}; part ${i}: ${attributeList(parts[i])}); ` +
        'give every part the same attributes, or add the odd ones as separate meshes.'
    }
    const odd = Object.keys(first.attributes).find((name) => layout(parts[i].getAttribute(name)) !== layout(first.getAttribute(name)))
    if (odd !== undefined) return `attribute "${odd}" has a different layout in part ${i}; add that part as a separate mesh.`
  }
  return 'parts have different morph targets; add them as separate meshes.'
}

// three's merge returns null when only some parts are indexed (RoundedBoxGeometry never is),
// and a null geometry fails later with an error that names nothing the script wrote
export function mergeParts(geometries: THREE.BufferGeometry[], useGroups = false): THREE.BufferGeometry {
  if (!Array.isArray(geometries) || geometries.length === 0) throw new Error('addons.mergeGeometries: pass an array of at least one geometry.')
  const mixed = geometries.some((g) => g.index !== null) && geometries.some((g) => g.index === null)
  const parts = mixed ? geometries.map((g) => (g.index === null ? g : g.toNonIndexed())) : geometries
  const merged = mergeGeometries(parts, useGroups)
  if (merged === null) throw new Error(`addons.mergeGeometries: ${mergeFailure(parts)}`)
  if (geometries.every((geometry) => geometry.userData.keepUVs === true)) merged.userData.keepUVs = true
  return merged
}

// Decentraland's client ignores vertex colours, so a model coloured that way would look different there
export function stripVertexColors(root: THREE.Object3D): string[] {
  let parts = 0
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const geometry: THREE.BufferGeometry = node.geometry
    const colored = geometry.getAttribute('color') !== undefined || (node instanceof THREE.InstancedMesh && node.instanceColor !== null)
    if (!colored) return
    geometry.deleteAttribute('color')
    if (node instanceof THREE.InstancedMesh) node.instanceColor = null
    parts++
  })
  return parts === 0 ? [] : [`Removed vertex colours from ${parts} part${parts === 1 ? '' : 's'}: Decentraland ignores them. Colour parts with materials instead.`]
}

function reverseWinding(out: THREE.BufferGeometry, start = 0, count?: number) {
  if (out.index === null) out.setIndex([...Array(out.getAttribute('position').count).keys()])
  const index = out.index!
  const end = count === undefined ? index.count : start + count
  for (let i = start; i + 2 < end; i += 3) {
    const b = index.getX(i + 1)
    index.setX(i + 1, index.getX(i + 2))
    index.setX(i + 2, b)
  }
}

export function flipped(geometry: THREE.BufferGeometry, turnNormals = true): THREE.BufferGeometry {
  const out = geometry.clone()
  reverseWinding(out)
  const normal = out.getAttribute('normal')
  if (turnNormals && normal !== undefined) {
    for (let i = 0; i < normal.count; i++) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i))
  }
  return out
}

function samplesOneTexel(uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): boolean {
  if (uv.count === 0) return false
  const u = uv.getX(0), v = uv.getY(0)
  for (let i = 1; i < uv.count; i++) {
    if (uv.getX(i) !== u || uv.getY(i) !== v) return false
  }
  return true
}

function sharedGeometry(root: THREE.Object3D) {
  const owners = new Map<ArrayBufferLike, THREE.BufferGeometry>()
  const shared = new Set<THREE.BufferGeometry>()
  root.traverse(node => {
    if (!('geometry' in node) || !(node.geometry instanceof THREE.BufferGeometry)) return
    const g: THREE.BufferGeometry = node.geometry
    for (const attr of [g.index, ...Object.values(g.attributes), ...Object.values(g.morphAttributes).flat()]) {
      if (!attr) continue
      const buffer = attr.array.buffer
      const owner = owners.get(buffer)
      if (owner) shared.add(owner).add(g)
      else owners.set(buffer, g)
    }
  })
  return shared
}

// Decentraland reads glTF with x negated (left-handed), so x is mirrored here to make the script's +x the
// scene's east; u turns too, so text and images still read forward from the front
export function toSceneAxes(root: THREE.Object3D, clips: readonly THREE.AnimationClip[]): void {
  const mirror = new THREE.Matrix4().makeScale(-1, 1, 1)
  const conjugate = (m: THREE.Matrix4): THREE.Matrix4 => m.premultiply(mirror).multiply(mirror)
  const negate = (attribute: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined, component: 'X' | 'Y' | 'Z'): void => {
    if (attribute === undefined) return
    for (let i = 0; i < attribute.count; i++) attribute[`set${component}`](i, -attribute[`get${component}`](i))
  }
  const shared = sharedGeometry(root)
  const done = new Map<string, THREE.BufferGeometry>()
  const mirrored = (geometry: THREE.BufferGeometry, faces: boolean): THREE.BufferGeometry => {
    const key = `${geometry.uuid}:${faces}`
    let out = done.get(key)
    if (out !== undefined) return out
    // Cloning a primitive constructs its default mesh before copying the actual vertices.
    const copy = shared.has(geometry) ? geometry.clone() : geometry
    for (const name of ['position', 'normal'] as const) {
      negate(copy.getAttribute(name), 'X')
      for (const target of copy.morphAttributes[name] ?? []) negate(target, 'X')
    }
    // tangent' = -mirror(tangent) once u is turned, which leaves its handedness w as it was
    negate(copy.getAttribute('tangent'), 'Y')
    negate(copy.getAttribute('tangent'), 'Z')
    for (const [name, uv] of Object.entries(copy.attributes)) {
      if (!/^uv\d*$/.test(name)) continue
      // A part painted from one atlas swatch has no image direction to reverse.
      if (name === 'uv' && geometry.userData.keepUVs === true && samplesOneTexel(uv)) continue
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i))
    }
    // lines and points have no faces to turn, and their vertex order is their shape
    if (faces) reverseWinding(copy)
    out = copy
    done.set(key, out)
    return out
  }
  const skeletons = new Set<THREE.Skeleton>()
  root.traverse((node) => {
    node.position.x = -node.position.x
    node.quaternion.set(node.quaternion.x, -node.quaternion.y, -node.quaternion.z, node.quaternion.w)
    if (!node.matrixAutoUpdate) conjugate(node.matrix)
    if (node instanceof THREE.InstancedMesh) {
      const matrix = new THREE.Matrix4()
      for (let i = 0; i < node.count; i++) {
        node.getMatrixAt(i, matrix)
        node.setMatrixAt(i, conjugate(matrix))
      }
    }
    if (node instanceof THREE.SkinnedMesh) {
      conjugate(node.bindMatrix)
      conjugate(node.bindMatrixInverse)
      if (!skeletons.has(node.skeleton)) {
        skeletons.add(node.skeleton)
        for (const inverse of node.skeleton.boneInverses) conjugate(inverse)
      }
    }
    if ('geometry' in node && node.geometry instanceof THREE.BufferGeometry) node.geometry = mirrored(node.geometry, node instanceof THREE.Mesh)
  })
  // a track keeps the values array it was given, so tracks can share one
  const turnedValues = new Set<ArrayLike<number>>()
  for (const track of new Set(clips.flatMap((clip) => clip.tracks))) {
    if (turnedValues.has(track.values)) continue
    turnedValues.add(track.values)
    const { propertyName, propertyIndex } = THREE.PropertyBinding.parseTrackName(track.name)
    const turned = propertyName === 'position' ? ['x'] : propertyName === 'quaternion' ? ['y', 'z'] : []
    const stride = propertyName === 'position' ? 3 : 4
    track.values.forEach((value, i) => {
      if (propertyIndex === undefined ? turned.includes('xyzw'[i % stride]) : turned.includes(propertyIndex)) track.values[i] = -value
    })
  }
  root.updateMatrixWorld(true)
}

const sides = (mesh: THREE.Mesh): THREE.Side[] => [mesh.material].flat().map((material) => material.side)

// Seen from behind, a surface shows its texture mirrored, so the back copy turns u about the middle of the
// geometry's own u range: 0–1 becomes 1−u, a tiled 0–4 stays tiled, an atlas cell stays in its cell
function mirroredU(geometry: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const [name, uv] of Object.entries(geometry.attributes)) {
    if (!/^uv\d*$/.test(name) || uv.count === 0) continue
    let low = Infinity
    let high = -Infinity
    for (let i = 0; i < uv.count; i++) {
      low = Math.min(low, uv.getX(i))
      high = Math.max(high, uv.getX(i))
    }
    for (let i = 0; i < uv.count; i++) uv.setX(i, low + high - uv.getX(i))
  }
  // with u reversed and the normal turned, the tangent turns too and its handedness w stays
  const tangent = geometry.getAttribute('tangent')
  if (tangent !== undefined) {
    for (let i = 0; i < tangent.count; i++) tangent.setXYZ(i, -tangent.getX(i), -tangent.getY(i), -tangent.getZ(i))
  }
  return geometry
}

// Decentraland culls back faces, so a double-sided part gets a back copy and a back-sided one turns around
export function singleSided(root: THREE.Object3D): void {
  const doubled: THREE.Mesh[] = []
  const reversed: THREE.Mesh[] = []
  root.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || node instanceof THREE.SkinnedMesh || /_collider/i.test(node.name)) return
    if (sides(node).every((side) => side === THREE.DoubleSide)) doubled.push(node)
    else if (sides(node).every((side) => side === THREE.BackSide)) reversed.push(node)
  })
  const turned = new Map<string, THREE.BufferGeometry>()
  // a back-sided part keeps its UVs: three shows it mirrored too, and turning it should not change its look
  const turn = (geometry: THREE.BufferGeometry, back: boolean): THREE.BufferGeometry => {
    const key = `${geometry.uuid}:${String(back)}`
    let out = turned.get(key)
    if (out === undefined) turned.set(key, out = back ? mirroredU(flipped(geometry)) : flipped(geometry))
    return out
  }
  for (const mesh of doubled) {
    // a child at its origin, so it follows the part and anything animating it
    const back = mesh.clone(false)
    back.name = ''
    back.position.set(0, 0, 0)
    back.quaternion.identity()
    back.scale.set(1, 1, 1)
    back.geometry = turn(mesh.geometry, true)
    mesh.add(back)
  }
  for (const mesh of reversed) mesh.geometry = turn(mesh.geometry, false)
  // front and back share the material, now one-sided, so it still counts once
  for (const mesh of [...doubled, ...reversed]) for (const material of [mesh.material].flat()) material.side = THREE.FrontSide
  root.updateMatrixWorld(true)
}

// Decentraland names parts <Model>_Part01…; pascal() leaves no '_', so no name can read as a collider
export function partNamer(model: string): { name: (node: THREE.Object3D) => string; nameAll: (root: THREE.Object3D) => void } {
  const prefix = pascal(model).slice(0, 40) || 'Model'
  const taken = new Set<string>()
  let count = 0
  const next = (): string => {
    let name: string
    do name = `${prefix}_Part${String(++count).padStart(2, '0')}`
    while (taken.has(name))
    taken.add(name)
    return name
  }
  return {
    name: (node) => {
      if (node.name === '') node.name = next()
      return node.name
    },
    // never renames a part the script named
    nameAll: (root) => {
      root.traverse((node) => { if (node.name !== '') taken.add(node.name) })
      root.traverse((node) => { if (node !== root && node.name === '') node.name = next() })
    }
  }
}

const shown = (node: THREE.Object3D, root: THREE.Object3D): boolean => {
  for (let at: THREE.Object3D | null = node; at !== null && at !== root; at = at.parent) if (!at.visible) return false
  return root.visible
}

function animatedNodes(root: THREE.Object3D, clips: readonly THREE.AnimationClip[], scope: 'target' | 'tree' = 'tree') {
  const targets = new Set(clips.flatMap((clip) => clip.tracks.map((track) => THREE.PropertyBinding.parseTrackName(track.name).nodeName)))
  const held = new Set<THREE.Object3D>()
  root.traverse((node) => {
    if (!targets.has(node.name) && !targets.has(node.uuid)) return
    if (scope === 'target') held.add(node)
    else {
      node.traverse((below) => held.add(below))
      node.traverseAncestors((above) => held.add(above))
    }
  })
  return held
}

const mergeMinimum = 5
const maxUint16Vertices = 65535

function mergeLayout(geometry: THREE.BufferGeometry) {
  const attributes = Object.entries(geometry.attributes)
    .map(([name, a]) => `${name}:${a.itemSize}:${String(a.normalized)}:${a.array.constructor.name}`).sort().join(',')
  return `${String(geometry.index !== null)}|${attributes}`
}

// A constant UV samples one swatch on every face.
export function packPaint(root: THREE.Object3D, clips: readonly THREE.AnimationClip[], detail?: ModelDetail): void {
  const materials = new Map<THREE.Material, number>()
  const uses = new Map<THREE.BufferGeometry, number>()
  root.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return
    uses.set(node.geometry, (uses.get(node.geometry) ?? 0) + 1)
    const paints: THREE.Material[] = Array.isArray(node.material) ? node.material : [node.material]
    for (const m of paints) materials.set(m, (materials.get(m) ?? 0) + 1)
  })
  if (materials.size < 2) return
  const limits = modelLimits(detail)
  const rescue = materials.size > limits.materials
  if (!rescue) {
    const textures = new Set<THREE.Texture>()
    for (const m of materials.keys()) for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v)
    if (textures.size >= limits.textures) return
  }
  // Swatches can follow a moving parent because they never reparent the mesh.
  const held = animatedNodes(root, clips, rescue ? 'target' : 'tree')
  const groups = new Map<string, Map<THREE.MeshStandardMaterial, THREE.Mesh[]>>()
  root.traverse(node => {
    if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh || node instanceof THREE.SkinnedMesh ||
        node.name || held.has(node) || !shown(node, root) || Object.keys(node.geometry.morphAttributes).length) return
    const m = node.material
    if (!(m instanceof THREE.MeshStandardMaterial) || m.type !== 'MeshStandardMaterial' || m.name ||
        m.transparent || m.opacity !== 1 || m.emissive.getHex() || m.vertexColors || m.wireframe ||
        m.color.toArray().some(c => c < 0 || c > 1) || !node.geometry.hasAttribute('position') ||
        !m.visible || Object.values(m).some(v => v instanceof THREE.Texture)) return
    if (!rescue && (uses.get(node.geometry) !== 1 || !node.geometry.hasAttribute('uv'))) return
    const layout = rescue ? '' : mergeLayout(node.geometry)
    const key = [layout, m.metalness, m.roughness, m.side, m.flatShading, m.alphaTest].join(':')
    const group = groups.get(key) ?? new Map<THREE.MeshStandardMaterial, THREE.Mesh[]>()
    const meshes = group.get(m) ?? []
    meshes.push(node)
    group.set(m, meshes)
    groups.set(key, group)
  })
  const batches = [...groups.values()].filter(group => {
    if (rescue) return group.size > 1
    // Keep a material intact if another layout, named part or animation also uses it.
    let parts = 0, draws = 0, indexedVertices = 0
    for (const [paint, meshes] of group) {
      if (meshes.length !== materials.get(paint)) {
        group.delete(paint)
        continue
      }
      parts += meshes.length
      draws += meshes.length >= mergeMinimum ? 1 : meshes.length
      for (const { geometry } of meshes) if (geometry.index) indexedVertices += geometry.getAttribute('position').count
    }
    // Avoid turning 16-bit indices into 32-bit ones for a smaller draw count.
    return group.size > 1 && parts >= mergeMinimum && draws >= 3 && indexedVertices <= maxUint16Vertices
  })
  const count = batches.reduce((n, g) => n + g.size, 0)
  if (count === 0) return
  const columns = THREE.MathUtils.ceilPowerOfTwo(Math.ceil(Math.sqrt(count)))
  // Keep each pigment in a separate 4x4 compression block.
  const width = columns * 4
  if (width > MODEL_LIMITS.largestTexture) return
  const pixels = new Uint8Array(width * width * 4)
  const map = new THREE.DataTexture(pixels, width, width)
  map.colorSpace = THREE.SRGBColorSpace
  let index = 0
  for (const batch of batches) {
    const paint = batch.keys().next().value!.clone()
    paint.map = map
    paint.color.set(0xffffff)
    for (const [m, meshes] of batch) {
      const x = index % columns * 4, y = Math.floor(index / columns) * 4
      const hex = m.color.getHex()
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++)
        pixels.set([hex >> 16, hex >> 8, hex, 255], ((y + i) * width + x + j) * 4)
      for (const mesh of meshes) {
        const geometry = uses.get(mesh.geometry) === 1 ? mesh.geometry : mesh.geometry.clone()
        const uv = new THREE.BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 2), 2)
        for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + 2) / width, (y + 2) / width)
        mesh.geometry = geometry.setAttribute('uv', uv)
        mesh.material = paint
      }
      index++
    }
  }
  map.needsUpdate = true
}

function groupedPaint(mesh: THREE.Mesh) {
  const { geometry, material } = mesh
  if (!Array.isArray(material) || !geometry.index || !geometry.groups.length ||
      geometry.drawRange.start !== 0 || geometry.drawRange.count !== Infinity) return false
  let end = 0
  for (const { start, count, materialIndex } of geometry.groups) {
    const paint = material[materialIndex ?? 0]
    if (start !== end || count <= 0 || count % 3 !== 0 || !(paint instanceof THREE.MeshStandardMaterial) ||
        !paint.visible || paint.transparent || paint.opacity !== 1 || Object.values(paint).some(v => v instanceof THREE.Texture)) return false
    end += count
  }
  return end === geometry.index.count
}

// Reorder indices after winding correction. Vertices on paint boundaries stay shared.
function regroupPaint(merged: THREE.BufferGeometry, meshes: THREE.Mesh[]) {
  const index = merged.index!.array
  const byPaint = new Map<THREE.Material, typeof index[]>()
  let offset = 0
  for (const mesh of meshes) {
    for (const { start, count, materialIndex } of mesh.geometry.groups) {
      const paint = (mesh.material as THREE.Material[])[materialIndex ?? 0]
      const faces = byPaint.get(paint) ?? []
      faces.push(index.subarray(offset + start, offset + start + count))
      byPaint.set(paint, faces)
    }
    offset += mesh.geometry.index!.count
  }
  const ordered = new Uint16Array(index.length)
  let next = 0
  for (const faces of byPaint.values()) {
    const start = next
    for (const face of faces) {
      ordered.set(face, next)
      next += face.length
    }
    merged.addGroup(start, next - start, merged.groups.length)
  }
  merged.setIndex(new THREE.BufferAttribute(ordered, 1))
  return [...byPaint.keys()]
}

// Each part is a draw call per material, so many static unnamed parts sharing one become one mesh.
// Merging copies shared geometry, so small groups stay apart: the file would only grow.
export function mergeStatic(root: THREE.Object3D, clips: readonly THREE.AnimationClip[], least = mergeMinimum): void {
  root.updateMatrixWorld(true)
  const held = animatedNodes(root, clips)
  const groups = new Map<string, THREE.Mesh[]>()
  root.traverse((node) => {
    // named parts are the script's
    if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh || node instanceof THREE.SkinnedMesh) return
    if (node.name !== '' || held.has(node) || !shown(node, root)) return
    const geometry: THREE.BufferGeometry = node.geometry
    if (Object.keys(geometry.morphAttributes).length > 0) return
    const material: THREE.Material | THREE.Material[] = node.material
    if (Array.isArray(material) && !groupedPaint(node)) return
    const key = `${Array.isArray(material) ? 'grouped' : material.uuid}|${mergeLayout(geometry)}`
    const matches = groups.get(key)
    if (matches) matches.push(node)
    else groups.set(key, [node])
  })
  const toRoot = root.matrixWorld.clone().invert()
  for (const meshes of groups.values()) {
    if (meshes.length < least) continue
    const parts: THREE.BufferGeometry[] = meshes.map(mesh => mesh.geometry)
    const vertices = parts.reduce((n, part) => n + part.getAttribute('position').count, 0)
    const grouped = Array.isArray(meshes[0].material)
    if (grouped && (vertices > maxUint16Vertices || new Set(parts).size !== parts.length)) continue
    if (vertices > modelVertexLimit('high')) throw Error('Too many vertices to merge. Reduce the detail of repeated pieces.')
    const merged = mergeGeometries(parts)
    if (merged === null) continue
    if (parts.every(part => part.userData.keepUVs === true)) merged.userData.keepUVs = true
    // Bake in the merged buffers. Cloning each input first counts the same vertices twice.
    const p = merged.getAttribute('position'), n = merged.getAttribute('normal'), t = merged.getAttribute('tangent')
    const vector = new THREE.Vector3(), matrix = new THREE.Matrix4(), normal = new THREE.Matrix3()
    let next = 0, firstIndex = 0
    for (const mesh of meshes) {
      matrix.multiplyMatrices(toRoot, mesh.matrixWorld)
      normal.getNormalMatrix(matrix)
      const count = mesh.geometry.getAttribute('position').count
      const length = mesh.geometry.index?.count ?? count
      if (matrix.determinant() < 0) reverseWinding(merged, firstIndex, length)
      firstIndex += length
      const end = next + count
      for (; next < end; next++) {
        vector.fromBufferAttribute(p, next).applyMatrix4(matrix)
        p.setXYZ(next, vector.x, vector.y, vector.z)
        if (n) {
          vector.fromBufferAttribute(n, next).applyNormalMatrix(normal)
          n.setXYZ(next, vector.x, vector.y, vector.z)
        }
        if (t) {
          vector.fromBufferAttribute(t, next).transformDirection(matrix)
          t.setXYZ(next, vector.x, vector.y, vector.z)
        }
      }
    }
    for (const mesh of meshes) {
      let emptied: THREE.Object3D | null = mesh.parent
      // what hangs below a merged part (a back copy, another material) stays where it is in the world
      for (const child of [...mesh.children]) emptied?.attach(child)
      mesh.removeFromParent()
      // groups the merge emptied would export as stray nodes
      const group = (node: THREE.Object3D): boolean => node instanceof THREE.Group || node.constructor === THREE.Object3D
      while (emptied !== null && emptied !== root && group(emptied) && emptied.children.length === 0 && emptied.name === '' && !held.has(emptied)) {
        const above: THREE.Object3D | null = emptied.parent
        emptied.removeFromParent()
        emptied = above
      }
    }
    root.add(new THREE.Mesh(merged, grouped ? regroupPaint(merged, meshes) : meshes[0].material))
  }
  root.updateMatrixWorld(true)
}
