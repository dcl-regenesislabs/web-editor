// Builds the built-in Leaderboard's 3D board: a panel with rounded corners inset in a frame
// that stands proud of it, a pill header for the title with a gold star on a medallion at
// each side, and two legs on foot plates. Each
// part is its own glTF node with its own material, so the board's script can paint them
// in the scene's UI Theme colours through GltfNodeModifiers; the colours baked in here
// are what a scene with no theme shows.
//
//   node scripts/generate-leaderboard.mjs     writes packages/kit/prefabs/leaderboard/board.glb
//
// The output is deterministic: scripts/generate-leaderboard.test.mjs regenerates it and
// checks the committed file is byte-identical. The layout matches the board's script:
// the places are cards between y 1.42 and 4.13 on the panel's -z face, the title sits on
// the header at y 4.45.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const BOARD_GLB = path.join(ROOT, 'packages/kit/prefabs/leaderboard/board.glb')

/** The parts the board's script recolours, by node name. */
export const BOARD_PARTS = ['panel', 'frame', 'header', 'medallion', 'star', 'legs']

const CENTRE_Y = 3
const FRAME = { w: 4.52, h: 3.84, r: 0.38, width: 0.14, front: -0.2, inner: -0.18, back: 0.2 }
const PANEL = { w: 4.42, h: 3.74, r: 0.32, front: -0.08, back: 0.12 }
const HEADER = { w: 3.96, h: 0.6, r: 0.2, y: 4.45, front: -0.18, back: -0.08 }
// a star medallion either side of the title
const MEDALLION = { x: 1.62, r: 0.25, front: -0.23, back: -0.18 }
const STAR = { outer: 0.18, inner: 0.075, front: -0.27, back: -0.22 }
const LEGS = { x: 1.52, top: 1.12, width: 0.14 }
const CORNER_STEPS = 6

// ── a mesh of flat-shaded triangles ──
export class Mesh {
  positions = []
  normals = []
  indices = []

  triangle(a, b, c) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const len = Math.hypot(...n) || 1
    const base = this.positions.length / 3
    for (const p of [a, b, c]) {
      this.positions.push(...p.map((value) => Math.round(value * 10000) / 10000))
      this.normals.push(n[0] / len, n[1] / len, n[2] / len)
    }
    this.indices.push(base, base + 1, base + 2)
  }

  quad(a, b, c, d) {
    this.triangle(a, b, c)
    this.triangle(a, c, d)
  }
}

/** The outline of a rounded rectangle centred at (cx, cy), counter-clockwise seen from -z. */
function roundedRect(cx, cy, w, h, r) {
  const points = []
  const corners = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 90], [-w / 2 + r, -h / 2 + r, 180], [w / 2 - r, -h / 2 + r, 270]]
  for (const [x, y, start] of corners) {
    for (let s = 0; s <= CORNER_STEPS; s++) {
      const a = ((start + (s / CORNER_STEPS) * 90) * Math.PI) / 180
      points.push([cx + x + Math.cos(a) * r, cy + y + Math.sin(a) * r])
    }
  }
  return points
}

function star(cx, cy, outer, inner) {
  return Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 === 0 ? outer : inner
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]
  })
}

function circle(cx, cy, r, steps) {
  return Array.from({ length: steps }, (_, i) => [cx + Math.cos((i / steps) * Math.PI * 2) * r, cy + Math.sin((i / steps) * Math.PI * 2) * r])
}

/** A flat shape pushed out along z from zFront (facing -z, where players stand) to zBack. */
function extrude(mesh, outline, zFront, zBack, cx, cy) {
  const n = outline.length
  for (let i = 0; i < n; i++) {
    const [ax, ay] = outline[i], [bx, by] = outline[(i + 1) % n]
    // a fan from the centre: every outline here is star-shaped around it
    mesh.triangle([cx, cy, zFront], [bx, by, zFront], [ax, ay, zFront])
    mesh.triangle([cx, cy, zBack], [ax, ay, zBack], [bx, by, zBack])
    mesh.quad([ax, ay, zFront], [bx, by, zFront], [bx, by, zBack], [ax, ay, zBack])
  }
}

/** A ring between an outer and an inner outline of the same length, its front edge sloping in to a bevel. */
function bevelledRing(mesh, outer, inner, zOuterFront, zInnerFront, zBack) {
  const n = outer.length
  for (let i = 0; i < n; i++) {
    const [ox, oy] = outer[i], [px, py] = outer[(i + 1) % n]
    const [ix, iy] = inner[i], [jx, jy] = inner[(i + 1) % n]
    mesh.quad([ox, oy, zOuterFront], [px, py, zOuterFront], [jx, jy, zInnerFront], [ix, iy, zInnerFront])
    mesh.quad([ox, oy, zBack], [ix, iy, zBack], [jx, jy, zBack], [px, py, zBack])
    mesh.quad([px, py, zOuterFront], [ox, oy, zOuterFront], [ox, oy, zBack], [px, py, zBack])
    mesh.quad([ix, iy, zInnerFront], [jx, jy, zInnerFront], [jx, jy, zBack], [ix, iy, zBack])
  }
}

/** A post narrowing upwards: four sides from a w0 square at y0 to a w1 square at y1. */
function post(mesh, x, z, y0, y1, w0, w1) {
  const at = (w, y) => [[x - w / 2, y, z - w / 2], [x + w / 2, y, z - w / 2], [x + w / 2, y, z + w / 2], [x - w / 2, y, z + w / 2]]
  const lo = at(w0, y0), hi = at(w1, y1)
  for (let i = 0; i < 4; i++) mesh.quad(lo[i], hi[i], hi[(i + 1) % 4], lo[(i + 1) % 4])
}

function foot(mesh, x, z) {
  // a rounded plate lying on the ground, under a post
  const plate = roundedRect(0, 0, 0.55, 0.36, 0.1)
  const top = 0.05
  for (let i = 0; i < plate.length; i++) {
    const [ax, az] = plate[i], [bx, bz] = plate[(i + 1) % plate.length]
    mesh.triangle([x, top, z], [x + ax, top, z + az], [x + bx, top, z + bz])
    mesh.quad([x + bx, top, z + bz], [x + ax, top, z + az], [x + ax, 0, z + az], [x + bx, 0, z + bz])
  }
}

/** Every part of the board, by node name. */
export function boardParts() {
  const parts = Object.fromEntries(BOARD_PARTS.map((name) => [name, new Mesh()]))
  extrude(parts.panel, roundedRect(0, CENTRE_Y, PANEL.w, PANEL.h, PANEL.r), PANEL.front, PANEL.back, 0, CENTRE_Y)
  bevelledRing(
    parts.frame,
    roundedRect(0, CENTRE_Y, FRAME.w, FRAME.h, FRAME.r),
    roundedRect(0, CENTRE_Y, FRAME.w - 2 * FRAME.width, FRAME.h - 2 * FRAME.width, FRAME.r - FRAME.width),
    FRAME.front, FRAME.inner, FRAME.back
  )
  extrude(parts.header, roundedRect(0, HEADER.y, HEADER.w, HEADER.h, HEADER.r), HEADER.front, HEADER.back, 0, HEADER.y)
  for (const x of [-MEDALLION.x, MEDALLION.x]) {
    extrude(parts.medallion, circle(x, HEADER.y, MEDALLION.r, 28), MEDALLION.front, MEDALLION.back, x, HEADER.y)
    extrude(parts.star, star(x, HEADER.y, STAR.outer, STAR.inner), STAR.front, STAR.back, x, HEADER.y)
  }
  for (const x of [-LEGS.x, LEGS.x]) {
    post(parts.legs, x, 0.02, 0, LEGS.top, LEGS.width, LEGS.width)
    foot(parts.legs, x, 0.02)
  }
  return parts
}

/** A box around the frame and the legs, so players cannot walk through the board. */
function colliderMesh() {
  const mesh = new Mesh()
  const box = (x0, x1, y0, y1, z0, z1) => {
    const c = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]
    for (const [a, b, cc, d] of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]) mesh.quad(c[a], c[b], c[cc], c[d])
  }
  box(-FRAME.w / 2, FRAME.w / 2, CENTRE_Y - FRAME.h / 2, CENTRE_Y + FRAME.h / 2, FRAME.front, FRAME.back)
  for (const x of [-LEGS.x, LEGS.x]) box(x - 0.15, x + 0.15, 0, CENTRE_Y - FRAME.h / 2, -0.15, 0.2)
  return mesh
}

// what the board looks like in a scene with no UI Theme: the theme palette of its fallback
// accent, blue #2F86EB, so a themed and an unthemed board are the same object
const srgbToLinear = (c) => c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
const hex = (n) => [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255)
const DEFAULT_LOOK = {
  panel: { color: hex(0x2f86eb), glow: 0.4, roughness: 0.6 },
  frame: { color: hex(0x6ccbf5), glow: 0.4, roughness: 0.6 },
  header: { color: hex(0x24538f), glow: 0.4, roughness: 0.6 },
  medallion: { color: hex(0x1b3f70), glow: 0.4, roughness: 0.6 },
  star: { color: hex(0xffd84a), glow: 0.6, roughness: 0.35 },
  legs: { color: hex(0x142a4a), glow: 0, roughness: 0.6, metallic: 0.5 }
}

export function boardGlb() {
  const parts = boardParts()
  const meshes = BOARD_PARTS.map((name, material) => ({ name, mesh: parts[name], material }))
  meshes.push({ name: 'board_collider', mesh: colliderMesh() })
  const materials = BOARD_PARTS.map((name) => {
    const look = DEFAULT_LOOK[name]
    const linear = srgbToLinear(look.color)
    return {
      name,
      pbrMetallicRoughness: { baseColorFactor: [...linear, 1], metallicFactor: look.metallic ?? 0, roughnessFactor: look.roughness },
      emissiveFactor: linear.map((v) => Math.min(1, v * look.glow))
    }
  })
  return writeGlb(meshes, materials)
}

export function boardTriangles() {
  const parts = boardParts()
  return BOARD_PARTS.reduce((sum, name) => sum + parts[name].indices.length / 3, 0)
}

/** Writes meshes and their materials as one binary glTF; the generator script names itself in the asset. */
export function writeGlb(meshes, materials, generator = 'dcl-editor scripts/generate-leaderboard.mjs') {
  const chunks = []
  let offset = 0
  const bufferViews = []
  const accessors = []
  const add = (array, target, type, componentType, count, extra = {}) => {
    const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
    const padded = Math.ceil(bytes.length / 4) * 4
    const view = new Uint8Array(padded)
    view.set(bytes)
    chunks.push(view)
    bufferViews.push({ buffer: 0, byteOffset: offset, byteLength: bytes.length, target })
    offset += padded
    accessors.push({ bufferView: bufferViews.length - 1, componentType, count, type, ...extra })
    return accessors.length - 1
  }
  const gltfMeshes = []
  const nodes = []
  for (const { name, mesh, material } of meshes) {
    const positions = Float32Array.from(mesh.positions)
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < positions.length; i++) {
      min[i % 3] = Math.min(min[i % 3], positions[i])
      max[i % 3] = Math.max(max[i % 3], positions[i])
    }
    const count = positions.length / 3
    const attributes = { POSITION: add(positions, 34962, 'VEC3', 5126, count, { min, max }) }
    if (material !== undefined) attributes.NORMAL = add(Float32Array.from(mesh.normals), 34962, 'VEC3', 5126, count)
    const indices = add(Uint16Array.from(mesh.indices), 34963, 'SCALAR', 5123, mesh.indices.length)
    gltfMeshes.push({ name, primitives: [{ attributes, indices, mode: 4, ...(material === undefined ? {} : { material }) }] })
    nodes.push({ name, mesh: gltfMeshes.length - 1 })
  }
  const json = {
    asset: { version: '2.0', generator },
    scene: 0,
    scenes: [{ nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes: gltfMeshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: offset }]
  }
  const jsonBytes = new TextEncoder().encode(JSON.stringify(json))
  const jsonPadded = Math.ceil(jsonBytes.length / 4) * 4
  const total = 12 + 8 + jsonPadded + 8 + offset
  const out = new Uint8Array(total)
  const dv = new DataView(out.buffer)
  dv.setUint32(0, 0x46546c67, true)
  dv.setUint32(4, 2, true)
  dv.setUint32(8, total, true)
  dv.setUint32(12, jsonPadded, true)
  dv.setUint32(16, 0x4e4f534a, true)
  out.fill(0x20, 20, 20 + jsonPadded)
  out.set(jsonBytes, 20)
  let at = 20 + jsonPadded
  dv.setUint32(at, offset, true)
  dv.setUint32(at + 4, 0x004e4942, true)
  at += 8
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const glb = boardGlb()
  fs.writeFileSync(BOARD_GLB, glb)
  console.log(`leaderboard/board.glb: ${(glb.length / 1024).toFixed(0)} KB, ${boardTriangles()} triangles`)
}
