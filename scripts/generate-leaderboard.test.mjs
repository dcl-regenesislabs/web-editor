// board.glb is a generated file: this checks the committed one is what the generator
// makes today, and that the parts the board's script recolours are there by name.
import fs from 'node:fs'
import { describe, it, expect } from 'vitest'
import { BOARD_GLB, BOARD_PARTS, boardGlb, boardTriangles } from './generate-leaderboard.mjs'

function readGlb(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  expect(dv.getUint32(0, true)).toBe(0x46546c67)
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + dv.getUint32(12, true))).trim())
}

describe('the leaderboard model', () => {
  const glb = boardGlb()
  const gltf = readGlb(glb)

  it('is committed exactly as the generator makes it (run node scripts/generate-leaderboard.mjs)', () => {
    expect(Buffer.compare(fs.readFileSync(BOARD_GLB), Buffer.from(glb))).toBe(0)
  })

  // leaderboard.ts paints these node names through GltfNodeModifiers
  it('names every part the script recolours, each with its own material', () => {
    const named = gltf.nodes.map((node) => node.name)
    expect(named).toEqual([...BOARD_PARTS, 'board_collider'])
    const materials = gltf.meshes.slice(0, BOARD_PARTS.length).map((mesh) => mesh.primitives[0].material)
    expect(new Set(materials).size).toBe(BOARD_PARTS.length)
    expect(gltf.meshes.at(-1).primitives[0].material).toBeUndefined()
  })

  it('stays a light prop, and the cards fit in front of the panel', () => {
    expect(boardTriangles()).toBeLessThanOrEqual(1500)
    const panel = gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION]
    // board-cards.ts lays the places between y 1.42 and 4.13, 3.9 m wide, at z -0.09
    expect(panel.min[0]).toBeLessThanOrEqual(-1.95)
    expect(panel.max[0]).toBeGreaterThanOrEqual(1.95)
    expect(panel.min[1]).toBeLessThanOrEqual(1.42)
    expect(panel.max[1]).toBeGreaterThanOrEqual(4.13)
    expect(panel.min[2]).toBeGreaterThan(-0.09)
  })
})
