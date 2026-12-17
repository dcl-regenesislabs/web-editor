// chest.glb is a generated file: this checks the committed one is what the generator makes today, and that it keeps
// the shape the Daily Reward's settings are written against.
import fs from 'node:fs'
import { describe, it, expect } from 'vitest'
import { CHEST, CHEST_GLB, CHEST_PARTS, CHEST_TOP, PLINTH, chestGlb } from './generate-daily-reward.mjs'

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

describe('the daily reward chest', () => {
  it('is committed exactly as the generator makes it (run node scripts/generate-daily-reward.mjs)', () => {
    expect(Buffer.compare(fs.readFileSync(CHEST_GLB), Buffer.from(chestGlb()))).toBe(0)
  })

  // the Daily Reward's Transform is the plinth's foot, and its line floats over the lid
  it('stands on its origin, with its line above the lid', () => {
    const { min, max } = bounds(readGlb(chestGlb()))
    expect(min[1]).toBeCloseTo(0, 5)
    expect(max[1]).toBeCloseTo(CHEST_TOP + 0.018, 3)
    expect(max[0] - min[0]).toBeCloseTo(PLINTH.width, 5)
    expect(CHEST.width).toBeLessThan(PLINTH.width)
    const script = fs.readFileSync(new URL('../packages/kit/prefabs/daily-reward/scripts/daily-reward.ts', import.meta.url), 'utf8')
    expect(Number(/const LABEL_HEIGHT = ([\d.]+)/.exec(script)?.[1])).toBeGreaterThan(max[1] + 0.25)
  })

  it('names each part and gives it its own material', () => {
    const gltf = readGlb(chestGlb())
    expect(gltf.nodes.map((node) => node.name)).toEqual(CHEST_PARTS)
    expect(gltf.materials.map((material) => material.name)).toEqual(CHEST_PARTS)
  })
})
