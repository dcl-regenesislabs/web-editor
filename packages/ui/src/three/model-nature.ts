import * as THREE from 'three'
import { bounded, count, keepUVs, seededRandom, tube, type Point3 } from './model-geometry'
import { MODEL_BUDGET } from './protocol'

// A leaf folds along its midrib and arches over the lower tier.
export function understoryPlant(seed: number, leaves: number, width: number) {
  const rand = seededRandom(seed)
  const positions: number[] = [], uvs: number[] = [], indices: number[] = []
  for (let i = 0; i < leaves; i++) {
    const tier = i / leaves
    const angle = i * 2.4 + rand() * 0.4
    const x = Math.cos(angle), z = Math.sin(angle)
    const reach = (0.88 - 0.63 * tier) * (0.8 + rand() * 0.2)
    const rise = (0.42 + tier * 0.66) * (0.82 + rand() * 0.18)
    const span = width * (1 - 0.45 * tier)
    const base = positions.length / 3
    positions.push(0, 0, 0,
      reach * x * 0.52 - z * span, rise * 0.82, reach * z * 0.52 + x * span,
      reach * x * 0.52, rise, reach * z * 0.52,
      reach * x * 0.52 + z * span, rise * 0.82, reach * z * 0.52 - x * span,
      reach * x, rise * (0.45 + tier * 0.78), reach * z)
    uvs.push(0.5, 0, 0, 0.5, 0.5, 0.5, 1, 0.5, 0.5, 1)
    for (const index of [0, 1, 2, 0, 2, 3, 1, 4, 2, 2, 4, 3]) indices.push(base + index)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return keepUVs(geometry)
}

export interface FoliageOptions {
  size?: Point3
  leaves?: number
  leafLength?: number
  seed?: number
  path?: readonly Point3[]
}

export function foliage({ size = [1.2, 0.8, 1.2], leaves = 90, leafLength = 0.22, seed = 1, path }: FoliageOptions = {}): THREE.BufferGeometry {
  count(leaves, 'leaves', 1, 1500)
  bounded(leafLength, 'leafLength', 0.005, 10)
  size.forEach((n) => bounded(n, 'size', 0.001, 1000))
  const random = seededRandom(seed)
  if (path !== undefined) {
    count(path.length, 'path.length', 2, 128)
    for (const point of path) {
      if (point.length !== 3) throw new Error('Each foliage path point needs [x,y,z].')
      point.forEach((n) => bounded(n, 'point', -10000, 10000))
    }
  }
  const curve = path === undefined ? null : new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)))
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = []
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < leaves; i++) {
    const azimuth = random() * Math.PI * 2, y = random() * 2 - 1
    const radial = Math.sqrt(1 - y * y)
    const outward = new THREE.Vector3(Math.cos(azimuth) * radial, y, Math.sin(azimuth) * radial)
    const t = 0.15 + 0.85 * (i + 0.5) / leaves
    const center = curve?.getPointAt(t) ?? outward.clone().multiplyScalar(Math.cbrt(random()) * 0.5).multiply(new THREE.Vector3(...size))
    const length = leafLength * (0.7 + random() * 0.6)
    const tangent = curve?.getTangentAt(t)
    let direction: THREE.Vector3
    if (tangent === undefined) {
      direction = new THREE.Vector3(outward.x, 0.3 + random() * 0.6, outward.z).normalize()
    } else {
      const reference = Math.abs(tangent.y) > 0.95 ? new THREE.Vector3(1, 0, 0) : up
      const lateral = new THREE.Vector3().crossVectors(tangent, reference).normalize()
      direction = lateral.applyAxisAngle(tangent, i * 2.399963 + random() * 0.5)
        .addScaledVector(tangent, 0.3).addScaledVector(up, 0.2).normalize()
    }
    const turn = new THREE.Quaternion().setFromUnitVectors(up, direction)
      .multiply(new THREE.Quaternion().setFromAxisAngle(up, random() * Math.PI * 2))
    const points = [[0, 0, 0], [-0.3, 0.45, -0.08], [0, 1, 0], [0.3, 0.45, -0.08]]
    const texels = [[0.5, 0], [0, 0.45], [0.5, 1], [1, 0.45]]
    for (let j = 0; j < points.length; j++) {
      const p = new THREE.Vector3(...points[j] as [number, number, number]).multiplyScalar(length).applyQuaternion(turn).add(center)
      positions.push(...p.toArray())
      // A soft outward normal keeps a foliage cluster readable without a separate material per leaf.
      const n = new THREE.Vector3(0, 0.35, 1).applyQuaternion(turn).addScaledVector(outward, 0.5).normalize()
      normals.push(...n.toArray())
      uvs.push(...texels[j])
    }
    const b = i * 4
    indices.push(b, b + 2, b + 1, b, b + 3, b + 2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return keepUVs(geometry)
}

export interface TreeOptions {
  height?: number
  width?: number
  branches?: number
  leaves?: number
  seed?: number
  trunkMaterial: THREE.Material
  leafMaterial: THREE.Material
  kind?: TreeKind
}

interface TreeKindSpec {
  build: (options: TreeOptions) => THREE.Group
  /** its width and height beside a broadleaf's, when a terrain scatters it */
  scattered: readonly [number, number]
  /** skinned with a plain material rather than leaf cards */
  plain?: true
}

const KINDS = {
  broadleaf: { build: (o) => broadleaf(o, false), scattered: [1, 1] },
  palm: { build: (o) => palm(o), scattered: [0.9, 1.3] },
  conifer: { build: (o) => conifer(o), scattered: [0.7, 1.4] },
  bare: { build: (o) => broadleaf(o, true), scattered: [1, 1] },
  cactus: { build: (o) => cactus(o), scattered: [0.45, 0.6], plain: true }
} satisfies Record<string, TreeKindSpec>

export type TreeKind = keyof typeof KINDS
const TREE_KINDS = Object.keys(KINDS) as TreeKind[]

export function treeKind(value: unknown = 'broadleaf'): TreeKind {
  if (typeof value !== 'string' || !Object.prototype.hasOwnProperty.call(KINDS, value)) throw new Error(`A tree's kind is one of ${TREE_KINDS.join(', ')}, not ${String(value)}.`)
  return value as TreeKind
}

export const scatteredTreeSize = (kind: TreeKind): readonly [number, number] => KINDS[kind].scattered

/** The material a kind's leaves take when the script gives none. */
export function leavesFor(kind: TreeKind, color?: THREE.ColorRepresentation): THREE.Material {
  const spec: TreeKindSpec = KINDS[kind]
  return spec.plain === true ? new THREE.MeshStandardMaterial({ color: color ?? '#5c8a3c', roughness: 0.75, metalness: 0 }) : leafMaterial(color)
}

export function tree(options: TreeOptions): THREE.Group {
  const kind = treeKind(options.kind)
  const width = bounded(options.width ?? 3.4, 'width', 0.1, 100)
  const height = bounded(options.height ?? 5, 'height', 0.2, 100)
  return fitted(KINDS[kind].build(options), width, height)
}

export function scatteredTree(options: TreeOptions, triangles: number): THREE.Group {
  const { width = 3.4, height = 5, branches = 5, leaves = 110, kind = 'broadleaf' } = options
  let result: THREE.Group
  if (kind === 'palm') result = palm(options, triangles)
  else if (kind === 'conifer') result = conifer(options, triangles)
  else if (kind === 'cactus') result = cactus(options, triangles)
  else {
    // Full limbs cost 252 faces each. Reserve the trunk, roots and two sides of each leaf.
    const fixed = (kind === 'bare' ? 512 : 608) + 252 * branches
    const cards = Math.min(leaves, Math.floor((triangles - fixed) / 4))
    if (kind === 'bare' ? triangles >= fixed : cards >= branches * 12)
      return tree({ ...options, leaves: Math.max(cards, branches * 6) })
    result = woodland(options, triangles)
  }
  return fitted(result, width, height)
}

function woodland({ width = 3.4, height: h = 5, kind, trunkMaterial, leafMaterial, seed }: TreeOptions, triangles: number) {
  const rng = seededRandom(seed)
  const root = new THREE.Group()
  const lean = h * (rng() - 0.5) * 0.15
  const trunk = (t: number): Point3 => [lean * t * t, t * h, 0]
  root.add(new THREE.Mesh(tube({
    points: [trunk(0), trunk(0.11), trunk(0.6), trunk(0.95)],
    radii: [h * 0.054, h * 0.032, h * 0.019, h * 0.002], segments: 7, sides: 6
  }), trunkMaterial))
  const limbs = Math.min(8, Math.max(4, Math.floor(triangles / 110)))
  const bare = kind === 'bare'
  const cards = Math.max(4, Math.floor((triangles - 96 - limbs * 24) / (4 * (limbs + 1))))
  for (let i = 0; i < limbs; i++) {
    const angle = i * 2.4 + rng() * 0.4
    const t = i / limbs
    const start = trunk(0.3 + t * 0.48)
    const reach = width * (0.48 - 0.17 * t) * (0.8 + rng() * 0.3)
    const rise = h * (0.12 + rng() * 0.11)
    const at = (f: number, y: number): Point3 => [
      start[0] + Math.cos(angle) * reach * f, start[1] + rise * y, Math.sin(angle) * reach * f
    ]
    const branch = [start, at(0.55, 0.32), at(1, 1)]
    root.add(new THREE.Mesh(tube({ points: branch, radii: [h * 0.015, h * 0.009, h * 0.001], segments: 3, sides: 4, capped: false }), trunkMaterial))
    if (bare) {
      for (const side of [-1, 1]) {
        const [x, y, z] = at(0.82, 1.22)
        const tip: Point3 = [x - side * Math.sin(angle) * width * 0.17, y, z + side * Math.cos(angle) * width * 0.17]
        root.add(new THREE.Mesh(tube({ points: [branch[1], tip], radii: [h * 0.006, h * 0.0008], segments: 2, sides: 3, capped: false }), trunkMaterial))
      }
    } else {
      root.add(new THREE.Mesh(foliage({ path: [at(0.37, 0.22), ...branch.slice(1)], leaves: cards, leafLength: h * 0.21, seed: Math.floor(rng() * 1e7) }), leafMaterial))
    }
  }
  if (!bare) root.add(new THREE.Mesh(foliage({ path: [trunk(0.72), trunk(0.95)], leaves: cards, leafLength: h * 0.18, seed }), leafMaterial))
  return root
}

function broadleaf({ height = 5, width = 3.4, branches = 9, leaves, seed = 1, trunkMaterial, leafMaterial }: TreeOptions, bare: boolean): THREE.Group {
  count(branches, 'branches', 3, 16)
  // Reserve trunk, roots, leader leaves and each branch before allocating two-sided foliage.
  const maximum = Math.min(1500, Math.floor((MODEL_BUDGET.triangles - 608 - branches * 252) / 4))
  leaves ??= Math.min(1200, maximum)
  if (!bare) count(leaves, 'leaves', branches * 6, maximum)
  const random = seededRandom(seed)
  const root = new THREE.Group()
  const bendX = (random() - 0.5) * height * 0.09, bendZ = (random() - 0.5) * height * 0.09
  const trunkAt = (t: number): Point3 => [bendX * t * t, height * t, bendZ * t * t]
  root.add(new THREE.Mesh(tube({
    points: [trunkAt(0), trunkAt(0.22), trunkAt(0.48), trunkAt(0.72), trunkAt(0.94)],
    radii: [height * 0.044, height * 0.029, height * 0.021, height * 0.012, height * 0.002], segments: 16, sides: 8
  }), trunkMaterial))
  for (let i = 0; i < 5; i++) {
    const angle = i / 5 * Math.PI * 2 + random() * 0.4
    const radius = height * (0.055 + random() * 0.025)
    root.add(new THREE.Mesh(tube({
      points: [[Math.cos(angle) * radius, height * 0.008, Math.sin(angle) * radius], [Math.cos(angle) * radius * 0.45, height * 0.04, Math.sin(angle) * radius * 0.45], trunkAt(0.11)],
      radii: [height * 0.004, height * 0.018, height * 0.022], segments: 3, sides: 6
    }), trunkMaterial))
  }
  for (let i = 0; i < branches; i++) {
    const fraction = i / (branches - 1)
    const t = 0.38 + fraction * 0.34
    const start = new THREE.Vector3(...trunkAt(t))
    const angle = i * 2.399963 + random() * 0.45
    const reach = width * (0.30 + Math.sin(fraction * Math.PI) * 0.16) * (0.8 + random() * 0.4)
    const end = start.clone().add(new THREE.Vector3(Math.cos(angle) * reach, height * (0.10 + random() * 0.08), Math.sin(angle) * reach))
    const middle = start.clone().lerp(end, 0.55).add(new THREE.Vector3(0, -height * 0.035, 0))
    const points = [start.toArray(), middle.toArray(), end.toArray()]
    root.add(new THREE.Mesh(tube({ points, radii: [height * 0.014 * (1 - fraction * 0.4), height * 0.007, height * 0.0015], segments: 6, sides: 6 }), trunkMaterial))
    const leafCount = Math.floor(leaves / branches) + (i < leaves % branches ? 1 : 0)
    for (const [j, sign] of [-1, 0, 1].entries()) {
      const twigStart = start.clone().lerp(middle, 0.7 + j * 0.1)
      const tip = end.clone().add(new THREE.Vector3(-Math.sin(angle) * width * 0.22 * sign, height * (0.04 + random() * 0.04), Math.cos(angle) * width * 0.22 * sign))
      const path = [twigStart.toArray(), middle.clone().lerp(tip, 0.5).toArray(), tip.toArray()]
      root.add(new THREE.Mesh(tube({ points: path, radii: [height * 0.004, height * 0.002, height * 0.0007], segments: 3, sides: 4 }), trunkMaterial))
      const twigLeaves = Math.floor(leafCount / 3) + (j < leafCount % 3 ? 1 : 0)
      for (let k = 0; k < 2; k++) {
        const side = k === 0 ? -1 : 1
        const twigCurve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)))
        const shootStart = twigCurve.getPointAt(0.35 + k * 0.28)
        const shootEnd = tip.clone().add(new THREE.Vector3(
          -Math.sin(angle) * width * (0.12 + random() * 0.06) * side,
          height * (random() - 0.2) * 0.12,
          Math.cos(angle) * width * (0.12 + random() * 0.06) * side))
        const shoot = [shootStart.toArray(), shootStart.clone().lerp(shootEnd, 0.55).add(new THREE.Vector3(0, height * 0.025, 0)).toArray(), shootEnd.toArray()]
        root.add(new THREE.Mesh(tube({ points: shoot, radii: [height * 0.0015, height * 0.0008, height * 0.0003], segments: 2, sides: 3, capped: false }), trunkMaterial))
        const shootSeed = Math.floor(random() * 2147483647)
        if (!bare) root.add(new THREE.Mesh(foliage({ path: shoot, leaves: Math.floor(twigLeaves / 2) + (k < twigLeaves % 2 ? 1 : 0),
          leafLength: height * (leaves < 500 ? 0.11 : 0.075) * (sprigs.has(leafMaterial) ? 1.42 : 1), seed: shootSeed }), leafMaterial))
      }
    }
  }
  if (!bare) root.add(new THREE.Mesh(foliage({ path: [trunkAt(0.78), trunkAt(0.94)], leaves: 24, leafLength: height * (sprigs.has(leafMaterial) ? 0.118 : 0.05), seed }), leafMaterial))
  return root
}

// scales a built tree to its width and height, standing on its origin
function fitted(root: THREE.Group, width: number, height: number): THREE.Group {
  const bounds = new THREE.Box3().setFromObject(root), size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3())
  const scale = new THREE.Vector3(width / Math.max(size.x, size.z), height / size.y, width / Math.max(size.x, size.z))
  for (const child of root.children) {
    child.position.sub(new THREE.Vector3(center.x, bounds.min.y, center.z)).multiply(scale)
    child.scale.multiply(scale)
  }
  return root
}

// a leaning ringed trunk under a crown of drooping fronds
function palm({ height = 6, seed = 1, trunkMaterial, leafMaterial }: TreeOptions, triangles = Infinity): THREE.Group {
  const random = seededRandom(seed)
  const root = new THREE.Group()
  const segments = triangles < 1984 ? 9 : 24
  const leaflets = Math.max(4, Math.min(22, Math.floor((triangles - (segments + 1) * 16) / 72)))
  const lean = (0.12 + random() * 0.1) * height, turn = random() * Math.PI * 2
  const trunkAt = (t: number): Point3 => [Math.cos(turn) * lean * t * t, height * t, Math.sin(turn) * lean * t * t]
  root.add(new THREE.Mesh(tube({
    points: [0, 0.25, 0.5, 0.75, 0.97].map(trunkAt), radii: [height * 0.035, height * 0.026, height * 0.022, height * 0.02, height * 0.018], segments, sides: 8
  }), trunkMaterial))
  const top = new THREE.Vector3(...trunkAt(0.97))
  const fronds = 9
  for (let i = 0; i < fronds; i++) {
    const angle = i / fronds * Math.PI * 2 + random() * 0.3
    const reach = height * (0.42 + random() * 0.1)
    const out = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
    const path = [0, 0.3, 0.6, 0.85, 1].map((t) => top.clone().addScaledVector(out, reach * t)
      .add(new THREE.Vector3(0, height * (0.08 * Math.sin(t * Math.PI) - 0.32 * t * t), 0)).toArray() as Point3)
    root.add(new THREE.Mesh(frond(path, height * 0.16, leaflets), leafMaterial))
  }
  return root
}

// a palm frond: long narrow leaflets in pairs along a drooping rib, longest at its middle
function frond(path: Point3[], length: number, leaflets: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p)))
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = []
  const up = new THREE.Vector3(0, 1, 0)
  for (let i = 0; i < leaflets; i++) {
    const t = 0.08 + 0.9 * i / (leaflets - 1)
    const at = curve.getPointAt(t), along = curve.getTangentAt(t)
    const across = new THREE.Vector3().crossVectors(along, up).normalize()
    const size = length * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 1.15)))
    for (const side of [-1, 1]) {
      const out = across.clone().multiplyScalar(side).addScaledVector(along, 0.55).addScaledVector(up, -0.3).normalize()
      const width = along.clone().multiplyScalar(size * 0.09 * (22 / leaflets))
      const corners = [at, at.clone().addScaledVector(out, size * 0.45).add(width), at.clone().addScaledVector(out, size), at.clone().addScaledVector(out, size * 0.45).sub(width)]
      const normal = new THREE.Vector3().crossVectors(out, along).multiplyScalar(side).normalize()
      if (normal.y < 0) normal.negate()
      const b = positions.length / 3
      for (const [k, corner] of corners.entries()) {
        positions.push(...corner.toArray()); normals.push(...normal.toArray())
        uvs.push(...[[0.5, 0], [0, 0.45], [0.5, 1], [1, 0.45]][k])
      }
      indices.push(b, b + 2, b + 1, b, b + 3, b + 2)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  return keepUVs(geometry)
}

// tiers of drooping boughs that narrow to a spire
function conifer({ height = 7, seed = 1, trunkMaterial, leafMaterial }: TreeOptions, triangles = Infinity): THREE.Group {
  const random = seededRandom(seed)
  const root = new THREE.Group()
  root.add(new THREE.Mesh(tube({ points: [[0, 0, 0], [0, height * 0.5, 0], [0, height, 0]], radii: [height * 0.035, height * 0.02, height * 0.003], segments: 8, sides: 8 }), trunkMaterial))
  const tiers = 6
  const leaves = Math.max(2, Math.min(14, Math.floor((triangles - 144) / 120)))
  for (let tier = 0; tier < tiers; tier++) {
    const t = tier / tiers
    const y = height * (0.18 + t * 0.74)
    const reach = height * 0.3 * (1 - t) + height * 0.04
    const boughs = 6 - Math.floor(tier / 2)
    for (let i = 0; i < boughs; i++) {
      const angle = i / boughs * Math.PI * 2 + tier * 0.7 + random() * 0.3
      const out = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
      const path = [0.05, 0.5, 1].map((k) => new THREE.Vector3(0, y - reach * 0.35 * k * k, 0).addScaledVector(out, reach * k).toArray())
      root.add(new THREE.Mesh(foliage({ path, leaves, leafLength: height * 0.1 * Math.sqrt(14 / leaves), seed: Math.floor(random() * 2147483647) }), leafMaterial))
    }
  }
  return root
}

// a column with arms that bend up, skinned with the leaf material (a plain green one, not leaf cards)
function cactus({ height = 3, seed = 1, leafMaterial }: TreeOptions, triangles = Infinity): THREE.Group {
  const random = seededRandom(seed)
  const root = new THREE.Group()
  const segments = Math.max(5, Math.min(12, Math.floor(triangles / 68) - 1))
  const r = height * 0.08
  root.add(new THREE.Mesh(tube({ points: [[0, 0, 0], [0, height * 0.5, 0], [0, height * 0.97, 0], [0, height, 0]], radii: [r, r, r * 0.8, r * 0.2], segments, sides: 10 }), leafMaterial))
  const arms = 1 + Math.floor(random() * 3)
  for (let i = 0; i < arms; i++) {
    const angle = i / arms * Math.PI * 2 + random()
    const out = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
    const y = height * (0.35 + random() * 0.25)
    const elbow = height * (0.16 + random() * 0.06)
    const rise = height * (0.22 + random() * 0.15)
    const points = [[0, y, 0], [out.x * elbow * 0.7, y + rise * 0.05, out.z * elbow * 0.7], [out.x * elbow, y + rise * 0.3, out.z * elbow], [out.x * elbow, y + rise, out.z * elbow], [out.x * elbow, y + rise + r * 0.5, out.z * elbow]] as Point3[]
    root.add(new THREE.Mesh(tube({ points, radii: [r * 0.6, r * 0.62, r * 0.6, r * 0.55, r * 0.15], segments, sides: 8 }), leafMaterial))
  }
  return root
}

const sprigs = new WeakSet<THREE.Material>()
const leafMaterials = new Map<string, THREE.MeshStandardMaterial>()

function paintSprig(ctx: OffscreenCanvasRenderingContext2D, tint: THREE.Color) {
  const vein = tint.clone().lerp(new THREE.Color('#dbcf82'), 0.22).getStyle()
  ctx.strokeStyle = vein
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.moveTo(128, 510)
  ctx.lineTo(128, 80)
  ctx.stroke()
  function leaf(y: number, dx: number, dy: number, width: number, light: number) {
    const length = Math.hypot(dx, dy)
    ctx.save()
    ctx.translate(128, y)
    ctx.rotate(Math.atan2(dy, dx))
    const gradient = ctx.createLinearGradient(0, -width, 0, width)
    const base = tint.clone().multiplyScalar(light)
    gradient.addColorStop(0, base.clone().multiplyScalar(0.68).getStyle())
    gradient.addColorStop(0.49, base.clone().multiplyScalar(1.35).getStyle())
    gradient.addColorStop(0.51, base.clone().multiplyScalar(0.65).getStyle())
    gradient.addColorStop(1, base.getStyle())
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(length * 0.18, -width, length * 0.64, -width, length, 0)
    ctx.bezierCurveTo(length * 0.61, width, length * 0.19, width, 0, 0)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(length * 0.88, 0)
    ctx.lineWidth = 1.7
    ctx.stroke()
    ctx.restore()
  }
  for (const sign of [-1, 1]) {
    leaf(462, sign * 50, -83, 21, 0.79)
    leaf(405, sign * 85, -77, 32, 1.16)
    leaf(346, sign * 120, -71, 41, 0.96)
    leaf(284, sign * 102, -57, 37, 1.47)
    leaf(226, sign * 79, -48, 33, 1.24)
    leaf(175, sign * 53, -57, 25, 1.66)
  }
  leaf(157, 0, -143, 31, 1.45)
}

export function leafMaterial(color: THREE.ColorRepresentation = '#607b38', pattern: 'single' | 'sprig' = 'single'): THREE.MeshStandardMaterial {
  const tint = new THREE.Color(color)
  const clustered = pattern === 'sprig'
  const key = (clustered ? 'sprig:' : '') + tint.getHexString()
  const cached = leafMaterials.get(key)
  if (cached !== undefined) return cached
  const canvas = clustered ? new OffscreenCanvas(256, 512) : new OffscreenCanvas(128, 256)
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('Leaf textures need a 2D canvas.')
  if (clustered) paintSprig(ctx, tint)
  else {
    const gradient = ctx.createLinearGradient(0, 0, 128, 0)
    gradient.addColorStop(0, tint.clone().multiplyScalar(0.55).getStyle())
    gradient.addColorStop(0.45, tint.getStyle())
    gradient.addColorStop(1, tint.clone().multiplyScalar(0.72).getStyle())
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 128, 256)
    ctx.strokeStyle = tint.clone().lerp(new THREE.Color('#c4c886'), 0.3).getStyle()
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(64, 0)
    ctx.lineTo(64, 256)
    for (let y = 25; y < 240; y += 27) {
      ctx.moveTo(64, y)
      ctx.lineTo(0, y - 36)
      ctx.moveTo(64, y)
      ctx.lineTo(128, y - 36)
    }
    ctx.stroke()
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85, metalness: 0, side: THREE.DoubleSide })
  if (clustered) {
    material.alphaTest = 0.34
    sprigs.add(material)
  }
  leafMaterials.set(key, material)
  return material
}
