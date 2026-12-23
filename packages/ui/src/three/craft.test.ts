import * as T from 'three'
import { expect, it } from 'vitest'
import { MODEL_LIMITS } from './protocol'
import { craft, prepareCraft } from './craft'
import { canopy, shell } from './craft-surfaces'
import { mergeStatic, toSceneAxes } from './build-passes'

it('keeps the hero smooth while fitting a dense trail of small fittings in one model', () => {
  const root = new T.Group()
  const kit = craft(root, [])
  const trim = kit.smallParts()
  const color = '#558866'
  const hero = kit.oval(root, color, [0, 1, 0], 0.75)
  const triangles = (mesh: T.Mesh) => mesh.geometry.index!.count / 3
  const fittings = (tools: typeof trim) => [
    tools.oval(root, color, [1, 0, 0], [0.08, 0.1, 0.08]),
    tools.ring(root, color, [1, 0, 0], 0.08, 0.01, 'x'),
    tools.rod(root, color, [0, 0, 0], [0, 1, 0], 0.02),
    tools.wire(root, color, [[0, 0, 0], [0.2, 0.1, 0], [0.4, 0, 0]], [0.02, 0.04, 0.01]),
    tools.turn(root, color, [0, 0, 0], [[0, 0], [0.1, 0.1], [0, 0.2]])
  ]
  const full = fittings(kit)
  const light = fittings(trim)
  const cost = (parts: T.Mesh[]) => triangles(hero) + 180 * parts.reduce((sum, part) => sum + triangles(part), 0)
  expect(cost(full)).toBeGreaterThan(MODEL_LIMITS.triangles)
  expect(cost(light)).toBeLessThan(MODEL_LIMITS.triangles)
  expect(triangles(hero)).toBe(360)
  for (const [i, mesh] of light.entries()) {
    expect(triangles(mesh)).toBeLessThan(triangles(full[i]))
    expect(mesh.material).toBe(hero.material)
    expect(mesh.position.equals(full[i].position)).toBe(true)
    expect(mesh.quaternion.equals(full[i].quaternion)).toBe(true)
    expect(mesh.geometry.getAttribute('normal').array.every(Number.isFinite)).toBe(true)
    expect(mesh.geometry.getAttribute('uv').array.every(Number.isFinite)).toBe(true)
    const box = new T.Box3().setFromObject(mesh)
    const target = new T.Box3().setFromObject(full[i])
    expect(box.min.distanceTo(target.min)).toBeLessThan(0.01)
    expect(box.max.distanceTo(target.max)).toBeLessThan(0.01)
  }
})

it('lofts smooth outward normals across the seam, also for vertical profiles', () => {
  for (const end of [
    [2, 0, 0],
    [0, 2, 0],
    [0, 0, 2]
  ] as const) {
    const geo = shell([
      [0, 0, 0, 0.5, 0.3],
      [...end, 0.5, 0.3]
    ])
    const p = geo.getAttribute('position'),
      n = geo.getAttribute('normal')
    for (let i = 0; i < p.count; i++) {
      const v = new T.Vector3().fromBufferAttribute(p, i)
      const normal = new T.Vector3().fromBufferAttribute(n, i)
      expect(normal.dot(v)).toBeGreaterThan(0.25)
      if (i < 125 && i % 25 === 0)
        expect(normal.distanceTo(new T.Vector3().fromBufferAttribute(n, i + 24))).toBeLessThan(1e-6)
    }
  }
})

it('interpolates three design rails and supplies both faces', () => {
  const panel = canopy(
    [
      [0, 0, 0],
      [1, 0, 0]
    ],
    [
      [0, 0.5, 0.1],
      [1, 0.5, 0.1]
    ],
    [
      [0, 1, 0],
      [1, 1, 0]
    ]
  )
  expect(panel.sample(0.5, 0.5).z).toBeCloseTo(0.1)
  expect(panel.geometry.index?.count).toEqual(16 * 8 * 6 * 2)
  const n = panel.geometry.getAttribute('normal')
  expect(n.getZ(0)).toBeCloseTo(-n.getZ(n.count / 2))
})

it('rigs different parts to one skeleton, preserving the bind pose and forming an actual travelling wave', () => {
  const root = new T.Group(),
    clips: T.AnimationClip[] = []
  const { group, loft, oval, wave, loop } = craft(root, clips)
  const body = group(root)
  loft(body, '#2299ff', [
    [0, 0, 0, 0.1],
    [0.8, 0, 0, 0.22],
    [2, 0, 0, 0.02]
  ])
  oval(body, '#aa0000', [1.8, 0, 0], 0.12)
  const bend = wave(body, [0.1, 0, 0], [2, 0, 0], 16, 'y', 8)
  loop('Move', 2, bend)
  toSceneAxes(root, clips)
  mergeStatic(root, clips)
  const meshes = root.children.filter((n): n is T.SkinnedMesh => n instanceof T.SkinnedMesh)
  expect(meshes).toHaveLength(2)
  expect(meshes[0].skeleton).toBe(meshes[1].skeleton)
  for (const mesh of meshes) {
    const w = mesh.geometry.getAttribute('skinWeight')
    const indices = mesh.geometry.getAttribute('skinIndex')
    for (let i = 0; i < w.count; i++) {
      expect(w.getX(i) + w.getY(i)).toBeCloseTo(1, 6)
      if (!w.getY(i)) expect(indices.getY(i)).toBe(0)
      if (!w.getX(i)) expect(indices.getX(i)).toBe(0)
    }
  }
  expect(clips[0].tracks.length).toBe(8)
  const tip = () => {
    root.updateMatrixWorld(true)
    return meshes[1].getVertexPosition(1, new T.Vector3())
  }
  expect(tip().x).toBeCloseTo(-1.8, 1)
  const mixer = new T.AnimationMixer(root)
  mixer.clipAction(clips[0]).play()
  mixer.setTime(0.25)
  const start = tip()
  mixer.setTime(1.25)
  expect(start.distanceTo(tip())).toBeGreaterThan(0.1)
  mixer.setTime(2.25)
  expect(start.distanceTo(tip())).toBeLessThan(1e-5)
  const out = prepareCraft(root, clips)
  expect(out).toBeInstanceOf(T.Scene)
  for (const mesh of meshes) expect(mesh.parent).toBe(out)
})

it('bakes only changed channels, preserving the pivot and restoring the neutral pose', () => {
  const root = new T.Group(),
    clips: T.AnimationClip[] = []
  const { group, loop, radial, box } = craft(root, clips)
  const axle = group(root, [0, 1, 0])
  radial(axle, 12, 'z', (p) => box(p, 0xff8800, [0, 1, 0], [0.1, 2, 0.1]))
  loop('Spin', 3, (t) => {
    axle.rotation.z = t
  })
  expect(clips[0].tracks.map((t) => t.name)).toEqual([axle.name + '.quaternion'])
  expect(axle.rotation.z).toBeCloseTo(0)
  prepareCraft(root, clips)
  expect(axle.children).toHaveLength(1)
  expect(axle.children[0]).toBeInstanceOf(T.Mesh)
  expect(() => loop('Empty', 1, () => {})).toThrow(/Empty motion/)
  expect(() =>
    loop('Bad', 3, () => {
      axle.position.y = NaN
    })
  ).toThrow(/Non-finite/)
  expect(axle.position.y).toBe(1)
})

it('generates signed unit tangents at the unused UV seams of the poles', () => {
  const root = new T.Group()
  const { oval } = craft(root, [])
  const piece = oval(root, new T.MeshStandardMaterial({ normalMap: new T.Texture() }), [0, 0, 0], 1)
  prepareCraft(root, [])
  const t = piece.geometry.getAttribute('tangent')
  for (let i = 0; i < t.count; i++) {
    expect(new T.Vector3().fromBufferAttribute(t, i).length()).toBeCloseTo(1, 5)
    expect(Math.abs(t.getW(i))).toBe(1)
  }
})

it('batches nested rigid frames without folding their motion into the parent', () => {
  const root = new T.Group()
  const clips: T.AnimationClip[] = []
  const { group, oval, loop } = craft(root, clips)
  const frame = group(root, [1, 0, 0])
  const wheel = group(frame, [0, 1, 0])
  for (const pivot of [frame, wheel]) {
    for (let i = 0; i < 4; i++) oval(pivot, 0xbb9900, [i * 0.2, 0, 0], 0.08)
  }
  loop('Move', 2, (phase) => {
    frame.position.x = 1 + Math.sin(phase)
    wheel.rotation.z = phase
  })
  prepareCraft(root, clips)
  mergeStatic(root, clips)
  expect(wheel.parent).toBe(frame)
  expect(frame.children).toHaveLength(2)
  expect(wheel.children).toHaveLength(1)
  const mixer = new T.AnimationMixer(root)
  mixer.clipAction(clips[0]).play()
  mixer.setTime(0.5)
  const tip = wheel.localToWorld(new T.Vector3(0.6, 0, 0))
  expect(tip.x).toBeCloseTo(2, 5)
  expect(tip.y).toBeCloseTo(1.6, 5)
})

it('combines shared materials, foliage, fittings and a rotating hub without invalid UVs', () => {
  const root = new T.Group()
  const clips: T.AnimationClip[] = []
  const { mat, pipe, arch, frond, wheel, loop } = craft(root, clips)
  const bronze = mat('#955b33'),
    green = mat('#367e64')
  const pivot = wheel(root, green, bronze, [3, 1, 2], 1, 10, 'x')
  pipe(
    root,
    green,
    bronze,
    [
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0]
    ],
    0.1
  )
  const stones = arch(root, bronze, [0, 1, 0], 2, 0.4, 0.8)
  frond(root, green, bronze, [0, 0, 0], [0, 2, 0], 0.6)
  loop('Turn', 3, (phase) => {
    pivot.rotation.x = phase
  })
  const bounds = new T.Box3().setFromObject(stones)
  expect(bounds.max.y).toBeGreaterThan(3.4)
  expect(clips[0].tracks.map((track) => track.name)).toEqual([pivot.name + '.quaternion'])
  const out = prepareCraft(root, clips)
  expect(out.getObjectByName(pivot.name)).toBe(pivot)
  out.traverse((node) => {
    if (!(node instanceof T.Mesh)) return
    expect([green, bronze]).toContain(node.material)
    for (const key of ['position', 'normal', 'uv'])
      expect(node.geometry.getAttribute(key).array.every(Number.isFinite)).toBe(true)
  })
})

it('animates oval scale relative to the authored dimensions without expanding to a unit sphere', () => {
  const root = new T.Group()
  const { oval } = craft(root, [])
  const core = oval(root, '#ffaa33', [0, 0, 0], [0.22, 0.45, 0.12])
  core.name = 'Core'
  expect(core.scale.toArray()).toEqual([1, 1, 1])
  const clip = new T.AnimationClip('Grow', 1, [
    new T.VectorKeyframeTrack('Core.scale', [0, 1], [0.2, 0.2, 0.2, 1, 1, 1])
  ])
  const mixer = new T.AnimationMixer(root)
  mixer.clipAction(clip).play()
  for (const t of [0, 0.5, 0.99]) {
    mixer.setTime(t)
    const size = new T.Box3().setFromObject(root).getSize(new T.Vector3())
    const expected = new T.Vector3(0.44, 0.9, 0.24).multiplyScalar(0.2 + 0.8 * t)
    expect(size.distanceTo(expected)).toBeLessThan(1e-5)
  }
})
