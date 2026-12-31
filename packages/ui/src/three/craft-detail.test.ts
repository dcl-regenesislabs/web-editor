import * as T from 'three'
import { expect, it, vi } from 'vitest'
import { craft, prepareCraft } from './craft'
import { bladeRails, pile } from './craft-detail'
import type { Section } from './craft-surfaces'
import { toSceneAxes } from './build-passes'

const profile: Section[] = [
  [0, 0, 0, 0.03],
  [0, 0.1, 0.2, 0.12],
  [0, 0.2, 0.3, 0.11],
  [0, 0.35, 0.5, 0.01]
]

it('grows repeatable tapered fibers and keeps the painted direction across the scene conversion', () => {
  const smooth = pile(profile, 0)
  const hairy = pile(profile, 0.03)
  expect(hairy.index!.count).toBeGreaterThan(smooth.index!.count)
  expect(hairy.getAttribute('position').array).toEqual(pile(profile, 0.03).getAttribute('position').array)
  const root = new T.Group()
  const surface = new T.Mesh(hairy)
  root.add(surface)
  toSceneAxes(root, [])
  const uv = surface.geometry.getAttribute('uv')
  expect(uv.count).toBe(surface.geometry.getAttribute('position').count)
  for (let i = 0; i < uv.count; i++) if (uv.getY(i) !== hairy.getAttribute('uv').getY(i)) throw Error('Band moved')
  expect(Array.from(surface.geometry.getAttribute('normal').array).every(Number.isFinite)).toBe(true)
  expect(() => pile(profile, -1)).toThrow()
})

it('paints stripes on a single shared map that also follows the skinned export', () => {
  let pixels = new Uint8ClampedArray(0)
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext() {
        return this
      }
      createImageData(w: number, h: number) {
        pixels = new Uint8ClampedArray(w * h * 4)
        return { data: pixels }
      }
      putImageData() {}
    }
  )
  try {
    const root = new T.Group(),
      clips: T.AnimationClip[] = []
    const kit = craft(root, clips)
    const body = kit.group(root)
    const colors = ['#ff0000', '#0000ff']
    const a = kit.coat(body, colors, profile),
      b = kit.coat(body, colors, profile, 0.02)
    expect(a.material).toBe(b.material)
    expect(pixels[0]).toBeGreaterThan(180)
    expect(pixels.at(-2)).toBeGreaterThan(180)
    const bend = kit.wave(body, [0, 0, 0], [0, 0.35, 0.5])
    kit.loop('Wave', 2, bend)
    const result = prepareCraft(root, clips)
    expect(result.children.some((node) => node instanceof T.SkinnedMesh)).toBe(true)
    expect(clips[0].tracks.length).toBeGreaterThan(0)
  } finally {
    vi.unstubAllGlobals()
  }
})

it('reduces narrow leaves while retaining their outline and the detail of broad leaves', () => {
  const root = new T.Group()
  const standard = craft(root, []), high = craft(root, [], 'high')
  const leaf = (kit: typeof standard, length: number, width = 0.02) =>
    kit.blade(root, 0, [0, 0, 0], [0, 0, length], width, 0.01).geometry
  const small = leaf(standard, 0.06), full = leaf(high, 0.06)
  expect(small.index!.count).toBeLessThan(full.index!.count / 2)
  small.computeBoundingBox()
  full.computeBoundingBox()
  expect(small.boundingBox!.min.distanceTo(full.boundingBox!.min)).toBeLessThan(0.001)
  expect(small.boundingBox!.max.distanceTo(full.boundingBox!.max)).toBeLessThan(0.001)
  const medium = leaf(standard, 0.2, 0.06)
  expect(medium.index!.count).toBeLessThan(full.index!.count / 2)
  expect(medium.index!.count).toBeGreaterThan(small.index!.count)
  expect(leaf(standard, 1).index!.count).toBeLessThan(leaf(high, 1).index!.count / 2)
  expect(leaf(standard, 1, 0.4).index!.count).toBe(leaf(high, 1, 0.4).index!.count)
})

it('keeps both ends of an arched surface attached and adds branching details', () => {
  const { sample } = bladeRails([0, 0, 0], [0, 0, 1], 0.45, 0.1, 0.7)
  expect(sample(0.5, 0).length()).toBeCloseTo(0, 2)
  expect(sample(0.5, 1).z).toBeCloseTo(1)
  expect(sample(0.5, 0.5).y).toBeGreaterThan(0.08)
  const root = new T.Group()
  const leaf = craft(root, []).blade(root, 0, [0, 0, 0], [0, 0, 1], 0.5, 0.1, 0xffffff, 0)
  expect(leaf.children).toHaveLength(1)
  expect(() => bladeRails([0, 0, 0], [0, 0, 0], 1, 0, 0)).toThrow()
})

it.each(['x', 'y', 'z'] as const)('aligns ticks around %s and preserves the outer edge for major ticks', (axis) => {
  const root = new T.Group()
  const kit = craft(root, [])
  const band = kit.band(root, 0, [1, 2, 3], 1, 12, [0.01, 0.1, 0.02], axis, 3)
  expect(band.children).toHaveLength(12)
  for (const [i, tile] of band.children.entries()) {
    expect(tile.position[axis]).toBeCloseTo(0)
    const out = new T.Vector3(0, 1, 0).applyQuaternion(tile.quaternion)
    expect(out.dot(tile.position.clone().normalize())).toBeCloseTo(1)
    expect(tile.position.length() + (i % 3 === 0 ? 0.085 : 0.05)).toBeCloseTo(1.05)
  }
})
