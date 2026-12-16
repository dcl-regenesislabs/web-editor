// shop.glb is a generated file: this checks the committed one is what the generator makes today, and that it keeps
// the shape the Shop's settings are written against.
import fs from 'node:fs'
import { describe, it, expect } from 'vitest'
import { AWNING_TOP, COUNTER } from './generate-sell-point.mjs'
import { PICKAXE, PICKAXE_GLB, PICKAXE_PARTS, SHOP_GLB, SHOP_PARTS, TORCH, TORCH_GLB, TORCH_PARTS, pickaxeGlb, shopGlb, torchGlb } from './generate-shop.mjs'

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

describe('the shop model', () => {
  it('is committed exactly as the generator makes it (run node scripts/generate-shop.mjs)', () => {
    expect(Buffer.compare(fs.readFileSync(SHOP_GLB), Buffer.from(shopGlb()))).toBe(0)
  })

  it('stands on its origin, with the E label over its awning', () => {
    const { min, max } = bounds(readGlb(shopGlb()))
    expect(min[1]).toBeCloseTo(0, 5)
    expect(max[1]).toBeGreaterThan(AWNING_TOP)
    expect(max[1]).toBeLessThan(AWNING_TOP + 0.15)
    expect(max[0] - min[0]).toBeGreaterThan(COUNTER.width)
    const script = fs.readFileSync(new URL('../packages/kit/prefabs/shop/scripts/shop.ts', import.meta.url), 'utf8')
    expect(Number(/const PROMPT_HEIGHT = ([\d.]+)/.exec(script)?.[1])).toBeGreaterThan(max[1] + 0.25)
  })

  it('names each part and gives it its own material', () => {
    const gltf = readGlb(shopGlb())
    expect(gltf.nodes.map((node) => node.name)).toEqual(SHOP_PARTS)
    expect(gltf.materials.map((material) => material.name)).toEqual(SHOP_PARTS)
  })

  it('ships a torch and a pickaxe for the hand, held at their grip with the handle through the fist (z)', () => {
    for (const [file, glb, parts, size] of [[TORCH_GLB, torchGlb(), TORCH_PARTS, TORCH.flameTop], [PICKAXE_GLB, pickaxeGlb(), PICKAXE_PARTS, PICKAXE.head]]) {
      expect(Buffer.compare(fs.readFileSync(file), Buffer.from(glb))).toBe(0)
      const gltf = readGlb(glb)
      expect(gltf.nodes.map((node) => node.name)).toEqual(parts)
      const { min, max } = bounds(gltf)
      // longest along z, the grip (the origin) inside the handle, nothing past the hand-sized length
      expect(max[2] - min[2]).toBeGreaterThan(max[0] - min[0])
      expect(max[2] - min[2]).toBeGreaterThan(max[1] - min[1])
      expect(min[2]).toBeLessThan(0)
      expect(max[2]).toBeGreaterThan(0)
      expect(max[2]).toBeLessThanOrEqual(size + 0.04)
    }
  })
})
