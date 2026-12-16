import * as T from 'three'
import { expect, it } from 'vitest'
import { craft } from './craft'
import { geometryAudit } from './geometry-audit'
import { toSceneAxes, mergeStatic } from './build-passes'

function floorAt(root: T.Object3D, x: number, z: number, above: number) {
  const ray = new T.Raycaster(new T.Vector3(x, above, z), new T.Vector3(0, -1, 0), 0, 1.2)
  const floor = ray.intersectObject(root, true)[0]
  if (!floor?.face || floor.face.normal.y < 0.82) throw Error('Missing or steep deck at ' + [x, z, above])
  return floor.point.y
}

it.each([1, -1, 2, -2])('keeps a continuous two-metre-wide deck over %i turns after batching', (turns) => {
  const root = new T.Group()
  const kit = craft(root, [])
  const radius = 4.6,
    rise = 8,
    end = 2 * Math.PI * Math.abs(turns)
  kit.spiralRamp(root, 0x865020, 0xcc9933, [0, 0, 0], radius, rise, 2, turns)
  mergeStatic(root, [])
  root.updateMatrixWorld(true)
  for (const r of [radius - 0.75, radius, radius + 0.75]) {
    let previous = 0
    for (let i = 0; i <= 500; i++) {
      const angle = ((i * Math.abs(turns)) % 500) * ((2 * Math.PI) / 500)
      const y = floorAt(root, Math.sign(turns) * Math.sin(angle) * r, -Math.cos(angle) * r, previous + 0.45)
      expect(y).toBeGreaterThanOrEqual(previous - 1e-5)
      expect(y - previous).toBeLessThan((0.56 * end * r) / 500)
      if (i === 0) expect(y).toBeCloseTo(0)
      previous = y
    }
    expect(previous).toBeCloseTo(rise)
  }
  for (const x of [-0.6, 0, 0.6]) {
    expect(floorAt(root, x, -radius - 0.9, 1.1)).toBeCloseTo(0)
    expect(floorAt(root, x, -radius + 0.85, rise + 1.1)).toBeCloseTo(rise)
  }
})

it('joins straight ramps at the exact foot and landing heights', () => {
  const root = new T.Group()
  craft(root, []).ramp(root, 0x352316, 0xffff00, [2, 0.2, -4], 2, 3, 6)
  root.updateMatrixWorld(true)
  for (let i = 0; i < 60; i++) {
    const z = (i + 0.5) * 0.1
    expect(floorAt(root, 2, -4 + z, 0.7 + z / 2)).toBeCloseTo(0.2 + z / 2)
  }
})

it('rejects inaccessible widths, excessive grades and inadequate overhead clearance', () => {
  const root = new T.Group()
  const kit = craft(root, [])
  const origin = [0, 0, 0] as const
  expect(() => kit.ramp(root, 1, 2, origin, 1, 2, 8)).toThrow(/width/)
  expect(() => kit.spiralRamp(root, 1, 2, origin, 3, 9)).toThrow(/steep/)
  expect(() => kit.spiralRamp(root, 1, 2, origin, 5, 5, 2, 2)).toThrow(/clearance/)
  expect(() => kit.spiralRamp(root, 1, 2, origin, 5, 6, 2, 0.5)).toThrow(/integer/)
  expect(root.children).toHaveLength(0)
})

it.each([1, -1])(
  'connects the optional platform and detects a closed rail across the exit for direction %i',
  (turns) => {
    const root = new T.Group()
    const kit = craft(root, [])
    const rig = kit.group(root, [3, 1, -2], [0, 0.7, 0])
    kit.spiralRamp(rig, 1, 2, [0, 0, -0.3], 5.5, 6, 1.8, turns, true)
    expect(geometryAudit(root, [])).toEqual([])
    for (const x of [-0.45, 0, 0.45]) {
      for (let i = 0; i < 24; i++) {
        const pos = rig.localToWorld(new T.Vector3(x, 6, -5.8 + i * 0.1))
        expect(floorAt(root, pos.x, pos.z, pos.y + 0.4)).toBeCloseTo(pos.y)
      }
    }
    kit.ring(rig, 2, [0, 7, 0], 4.1, 0.05)
    toSceneAxes(root, [])
    expect(geometryAudit(root, [])).toEqual([expect.stringContaining('ramp 1 landing')])
  }
)

it('distinguishes a lintel from a wall at the foot of an inclined bridge', () => {
  const root = new T.Group(),
    kit = craft(root, [])
  kit.ramp(root, 1, 2, [2, 0, 0], 2, 3, 6)
  const lintel = kit.box(root, 1, [2, 2.3, -0.3], [3, 0.3, 0.3])
  expect(geometryAudit(root, [])).toEqual([])
  lintel.position.y = 1.5
  expect(geometryAudit(root, [])).toEqual([expect.stringContaining('ramp 1 foot')])
})
