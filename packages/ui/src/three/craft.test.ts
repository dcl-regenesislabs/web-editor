import * as T from 'three'
import { expect, it } from 'vitest'
import { craft, prepareCraft } from './craft'
import { completeRestPoses } from './craft-motion'
import { varies } from './geometry-audit'
import { canopy, shell } from './craft-surfaces'
import { mergeStatic, toSceneAxes } from './build-passes'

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

it('turns a profile in the XY plane with the same mesh and UVs as an explicit transform', () => {
  const root = new T.Group()
  const { turn } = craft(root, [])
  const profile: [number, number][] = [[0, 0], [0.3, 0], [0.2, 0.4], [0, 0.4]]
  const full = turn(root, '#883322', [1, 2, 0], profile, [0, 0, 0])
  const planar = turn(root, '#883322', [1, 2], profile)
  const upright = turn(root, '#883322', [1, 2, -3], profile, 0)
  expect(planar.position).toEqual(full.position)
  expect(upright.position.toArray()).toEqual([1, 2, -3])
  for (const part of [planar, upright]) {
    expect(part.quaternion.toArray()).toEqual(full.quaternion.toArray())
    for (const name of ['position', 'normal', 'uv']) {
      expect(part.geometry.getAttribute(name).array).toEqual(full.geometry.getAttribute(name).array)
    }
  }
  expect(() => turn(root, '#883322', [NaN, 1], profile)).toThrow(/finite/)
  expect(() => Reflect.apply(turn, null, [root, '#883322', [1, 2, 3], profile, 0.5])).toThrow(/finite/)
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

it.each([true, false])('restores a hidden group with a moving child across clip switches (idle first %s)', idleFirst => {
  const root = new T.Group()
  const clips: T.AnimationClip[] = []
  const { group, loop } = craft(root, clips)
  const stand = group(root)
  const lamp = group(stand)
  const rotor = group(lamp)
  lamp.scale.setScalar(0)
  if (idleFirst) loop('Idle', 2, () => { lamp.scale.setScalar(0) })
  loop('Active', 1, phase => {
    lamp.scale.setScalar(1)
    rotor.rotation.y = Math.sin(phase)
  })
  if (!idleFirst) loop('Off', 2, 'rest')
  completeRestPoses(root, clips)
  const active = clips[idleFirst ? 1 : 0]
  const idle = clips[idleFirst ? 0 : 1]
  expect(active.tracks).toHaveLength(2)
  expect(active.tracks[0].times).toHaveLength(2)
  expect(idle.tracks.map(t => t.name)).toEqual([lamp.name + '.scale', rotor.name + '.quaternion'])
  expect(idle.tracks.some(varies)).toBe(false)
  expect(active.tracks.some(varies)).toBe(true)
  const mixer = new T.AnimationMixer(root)
  mixer.clipAction(active).play()
  mixer.update(0.25)
  expect(lamp.scale.x).toEqual(1)
  expect(rotor.rotation.y).toBeCloseTo(1)
  mixer.stopAllAction()
  mixer.clipAction(idle).play()
  mixer.update(0.25)
  expect(lamp.scale.x).toEqual(0)
  expect(lamp.quaternion.w).toBe(1)
  expect(rotor.rotation.y).toBeCloseTo(0)
})

it('rejects an unpaired rest pose and a blank action', () => {
  const root = new T.Group()
  const clips: T.AnimationClip[] = []
  const { loop } = craft(root, clips)
  loop('Ready', 1, 'rest')
  expect(() => completeRestPoses(root, clips)).toThrow(/another clip/)
  expect(() => loop('Work', 1, () => {})).toThrow(/Empty motion/)
  const child = new T.Group()
  root.add(child)
  loop('Still', 1, () => { child.position.y = 1 })
  expect(() => completeRestPoses(root, clips)).toThrow(/moving parts/)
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
