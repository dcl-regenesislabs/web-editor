// stall.glb is a generated file: this checks the committed one is what the generator makes today, and that it keeps
// the shape the Sell Point's settings are written against.
import fs from 'node:fs'
import { describe, it, expect } from 'vitest'
import { AWNING_TOP, COUNTER, COUNTER_TOP, STALL_GLB, STALL_PARTS, stallGlb } from './generate-sell-point.mjs'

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

describe('the sell point model', () => {
  it('is committed exactly as the generator makes it (run node scripts/generate-sell-point.mjs)', () => {
    expect(Buffer.compare(fs.readFileSync(STALL_GLB), Buffer.from(stallGlb()))).toBe(0)
  })

  // the Sell Point's Transform is the stall's foot, and a sold item is drawn at itemHeight 1.05 above it
  it('stands on its origin, with its counter top just under where a sold item sits', () => {
    const { min, max } = bounds(readGlb(stallGlb()))
    expect(min[1]).toBeCloseTo(0, 5)
    expect(max[1]).toBeGreaterThan(AWNING_TOP)
    expect(max[1]).toBeLessThan(AWNING_TOP + 0.15)
    expect(max[0] - min[0]).toBeGreaterThan(COUNTER.width)
    expect(COUNTER_TOP).toBeLessThanOrEqual(1.05)
    expect(1.05 - COUNTER_TOP).toBeLessThan(0.05)
    const script = fs.readFileSync(new URL('../packages/kit/prefabs/sell-point/scripts/sell-point.ts', import.meta.url), 'utf8')
    expect(script).toContain('itemHeight: 1.05')
    // the E label floats over the awning, not under it
    expect(Number(/const PROMPT_HEIGHT = ([\d.]+)/.exec(script)?.[1])).toBeGreaterThan(max[1] + 0.25)
  })

  it('names each part and gives it its own material', () => {
    const gltf = readGlb(stallGlb())
    expect(gltf.nodes.map((node) => node.name)).toEqual(STALL_PARTS)
    expect(gltf.materials.map((material) => material.name)).toEqual(STALL_PARTS)
  })
})
