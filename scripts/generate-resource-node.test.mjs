// rock.glb and ore.glb are generated files: this checks the committed ones are what the generator makes today, and
// that each keeps the size the Resource Node's settings are written against.
import fs from 'node:fs'
import { describe, it, expect } from 'vitest'
import { ORE_GLB, ORE_SIZE, ROCK_GLB, ROCK_SIZE, oreGlb, rockGlb } from './generate-resource-node.mjs'

function readGlb(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  expect(dv.getUint32(0, true)).toBe(0x46546c67)
  return JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + dv.getUint32(12, true))).trim())
}

function bounds(gltf) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (const mesh of gltf.meshes) {
    const accessor = gltf.accessors[mesh.primitives[0].attributes.POSITION]
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], accessor.min[i])
      max[i] = Math.max(max[i], accessor.max[i])
    }
  }
  return { min, max }
}

describe('the resource node models', () => {
  it('are committed exactly as the generator makes them (run node scripts/generate-resource-node.mjs)', () => {
    expect(Buffer.compare(fs.readFileSync(ROCK_GLB), Buffer.from(rockGlb()))).toBe(0)
    expect(Buffer.compare(fs.readFileSync(ORE_GLB), Buffer.from(oreGlb()))).toBe(0)
  })

  // the node's Transform is the rock's foot, and the bar floats at barHeight 1.6 above it
  it('stand the rock on its origin, below the bar', () => {
    const { min, max } = bounds(readGlb(rockGlb()))
    expect(min[1]).toBeCloseTo(0, 5)
    expect(max[1]).toBeLessThan(1.4)
    expect(max[0] - min[0]).toBeGreaterThan(ROCK_SIZE.width * 0.8)
  })

  // the hand holds the lump at its origin, so it must be centred there and fist-sized
  it('centre the ore lump on the hand', () => {
    const { min, max } = bounds(readGlb(oreGlb()))
    for (let i = 0; i < 3; i++) {
      expect(Math.abs(min[i] + max[i]) / 2).toBeLessThan(ORE_SIZE * 0.3)
      expect(max[i] - min[i]).toBeLessThan(ORE_SIZE * 1.6)
    }
  })

  it('show stone and gold, each with its own material', () => {
    for (const glb of [rockGlb(), oreGlb()]) {
      const gltf = readGlb(glb)
      expect(gltf.nodes.map((node) => node.name)).toEqual(['stone', 'gold'])
      expect(gltf.materials.map((material) => material.name)).toEqual(['stone', 'gold'])
    }
  })
})
