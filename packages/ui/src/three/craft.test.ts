import * as T from 'three'
import { expect, it } from 'vitest'
import { craft, prepareCraft } from './craft'
import { canopy, shell } from './craft-surfaces'
import { mergeStatic, toSceneAxes } from './build-passes'

it('spends wire segments on bends and changes of thickness, keeping the length of the texture', () => {
  const root = new T.Group()
  const kit = craft(root, [])
  const path = [[0, 0, 0], [0, 1, 0], [0, 2, 0]] as const
  const straight = kit.wire(root, '#ffffff', [...path], 0.04).geometry
  const bulge = kit.wire(root, '#ffffff', [...path], [0.04, 0.09, 0.04]).geometry
  const bent = kit.wire(root, '#ffffff', [path[0], [1, 1, 0], path[2]], 0.04).geometry
  expect(straight.index!.count / 3).toBe(32)
  expect(Math.max(...straight.getAttribute('uv').array)).toBeCloseTo(2)
  bulge.computeBoundingBox()
  bent.computeBoundingBox()
  expect(bulge.boundingBox!.max.x).toBeCloseTo(0.09)
  expect(bent.boundingBox!.max.x).toBeCloseTo(1.04)
})

it('saves triangles on distant trim without flattening rounded silhouettes or nearby copies', () => {
  const root = new T.Group()
  const trim = (detail: 'repeat' | 'compact', bevel: number) =>
    craft(root, [], detail).box(root, '#ffccaa', [0, 0, 0], [0.6, 0.1, 0.1], bevel)
  const far = trim('compact', 0.015)
  const close = trim('repeat', 0.015)
  expect(far.geometry.index!.count).toBeLessThan(close.geometry.index!.count)
  expect(new T.Box3().setFromObject(far)).toEqual(new T.Box3().setFromObject(close))
  expect(trim('compact', 0.04).geometry.getAttribute('position').count).toBeGreaterThan(far.geometry.getAttribute('position').count)
})

it('preserves the silhouette of a repeated round body without adding detail to beads', () => {
  const root = new T.Group()
  const kit = craft(root, [], 'repeat')
  const body = kit.oval(root, '#cc8844', [0, 0, 0], 0.4)
  const dir = new T.Vector3(Math.sin(Math.PI / 16), 0, Math.cos(Math.PI / 16))
  const ray = new T.Raycaster(dir.clone(), dir.negate())
  expect(ray.intersectObject(body)[0].point.length()).toBeGreaterThan(0.4 * 0.98)
  const bead = kit.oval(root, '#cc8844', [0, 0, 0], 0.02)
  expect(bead.geometry.index!.count).toBeLessThan(body.geometry.index!.count)
})

it('reduces small matte curves while preserving their size and glossy highlights', () => {
  const root = new T.Group()
  const kit = craft(root, [])
  const trim = (tools: typeof kit, paint: T.Material) => [
    tools.oval(root, paint, [0, 0, 0], [0.05, 0.08, 0.02]),
    tools.ring(root, paint, [0, 0, 0], 0.12, 0.025),
    tools.rod(root, paint, [0, 0, 0], [0, 1, 0], 0.035)
  ]
  const matte = kit.mat('#cccccc', 'matte')
  const standard = trim(kit, matte)
  const glossy = trim(kit, kit.mat('#cccccc', 'enamel'))
  const detailed = trim(craft(root, [], 'high'), matte)
  for (const [i, part] of standard.entries()) {
    const original = detailed[i].geometry.index!.count
    expect(glossy[i].geometry.index!.count).toBe(original)
    expect(part.geometry.index!.count).toBeLessThanOrEqual(original / 2)
    const bounds = new T.Box3().setFromObject(part)
    const expected = new T.Box3().setFromObject(detailed[i])
    expect(bounds.min.distanceTo(expected.min) + bounds.max.distanceTo(expected.max)).toBeLessThan(1e-5)
  }
})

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
  expect(cost(full)).toBeGreaterThan(100_000)
  expect(cost(light)).toBeLessThan(100_000)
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

it('forms a broad deck with rolled edges in one continuous tapered mesh', () => {
  const root = new T.Group()
  const { loft } = craft(root, [])
  const sections: [number, number, number, number, number][] = [
    [0, 0, -1, 0.02, 0.15], [0, 0, 0, 0.05, 0.4], [0, 0, 1, 0.02, 0.12]
  ]
  const oval = loft(root, '#116677', sections).geometry
  const deck = loft(root, '#116677', sections, 24, 4).geometry
  const p = deck.getAttribute('position')
  const n = deck.getAttribute('normal')
  const mid = 4 * 25
  expect(p.getY(mid)).toBeCloseTo(0.05)
  expect(Math.abs(p.getX(mid + 6))).toBeCloseTo(0.4)
  expect(p.getY(mid + 3)).toBeGreaterThan(0.041)
  expect(p.getY(mid + 3)).toBeLessThan(0.045)
  expect(oval.getAttribute('position').getY(mid + 3)).toBeCloseTo(0.05 * Math.SQRT1_2)
  expect(new T.Vector3().fromBufferAttribute(n, mid).distanceTo(new T.Vector3().fromBufferAttribute(n, mid + 24))).toBeLessThan(1e-6)
  expect(deck.index?.count).toEqual(oval.index?.count)
  for (const profile of [8, 4096]) {
    const square = loft(root, '#116677', sections, 24, profile).geometry
    const corner = square.getAttribute('position')
    const extent = 2 ** (-1 / profile)
    expect(corner.getY(mid + 3)).toBeCloseTo(0.05 * extent, 6)
    expect(Math.abs(corner.getX(mid + 3))).toBeCloseTo(0.4 * extent, 6)
    expect(square.index?.count).toEqual(oval.index?.count)
  }
  expect(() => loft(root, '#116677', sections, 24, Infinity)).toThrow(/profile/)
})

it('reduces both dimensions of repeated lofts and keeps attachment points on the same sections', () => {
  const root = new T.Group()
  const kit = craft(root, [])
  const sections: [number, number, number, number, number][] = [
    [0, 0, 0, 0.03, 0.025], [0, 0.1, 0.03, 0.06, 0.08], [0.05, 0.2, 0.1, 0, 0]
  ]
  const full = kit.loft(root, '#116677', sections)
  const small = kit.smallParts().loft(root, '#116677', sections)
  expect(small.geometry.index!.count).toBeLessThan(full.geometry.index!.count * 0.3)
  for (const u of [0, 0.25, 0.5, 0.75]) {
    for (const v of [0, 0.5, 1]) expect(small.surface(u, v)).toEqual(full.surface(u, v))
  }
})

it('keeps attachments on the last ring when a loft requests more sides than supported', () => {
  const root = new T.Group()
  const body = craft(root, []).loft(root, '#116677', [[0, 0, 0, 1], [0, 0, 2, 0.5]], 96)
  expect(body.surface(1, 1)).toEqual([0, 0.5, 2])
})

it('fits trim to the rendered triangles across a curved loft, including its seam and end rings', () => {
  const root = new T.Group()
  const body = craft(root, []).loft(root, '#116677', [
    [0, 0, -1, 0.1, 0.1], [0.1, 0.4, 0, 0.5, 0.4], [0.2, 0, 1, 0.2, 0.1]
  ], 16, 4)
  const vertices = body.geometry.getAttribute('position')
  const at = (i: number) => new T.Vector3().fromBufferAttribute(vertices, i)
  const first = 4 * 17 + 1
  for (const [x, y, corner] of [[0.75, 0.25, 1], [0.25, 0.75, 17]]) {
    const pt = body.surface((1 + x) / 16, (4 + y) / 8)
    const expected = at(first).lerp(at(first + 18), 0.5).lerp(at(first + corner), 0.5)
    expect(new T.Vector3(...pt).distanceTo(expected)).toBeLessThan(1e-6)
    const lifted = body.surface((1 + x) / 16, (4 + y) / 8, 0.012)
    expect(new T.Vector3(...pt).distanceTo(new T.Vector3(...lifted))).toBeCloseTo(0.012)
  }
  expect(body.surface(0, 0)).toEqual(at(0).toArray())
  expect(body.surface(1, 1)).toEqual(body.surface(0, 1))
  expect(() => body.surface(0, 2)).toThrow(/along/)
})

it('fits details to the two visible sides of a curved sheet without resampling its formula', () => {
  const root = new T.Group()
  const { patch } = craft(root, [])
  const sheet = patch(root, '#ac673f', (u, v) => [u, v, u * u + v * v], 4, 4)
  const point = new T.Vector3(...sheet.surface(0.4, 0.6))
  for (const sign of [1, -1]) {
    const direction = new T.Vector3(0, 0, sign)
    const ray = new T.Raycaster(point.clone().sub(direction), direction)
    expect(ray.intersectObject(sheet)[0]?.distance).toBeCloseTo(1, 5)
  }
  expect(new T.Vector3(...sheet.surface(0.4, 0.6, 0.01)).distanceTo(point)).toBeCloseTo(0.01)
  const shared = new T.MeshStandardMaterial({ side: T.DoubleSide })
  const front = patch(root, shared, (u, v) => [u, v, 0], 2, 2, 'front')
  const behind = new T.Raycaster(new T.Vector3(0.5, 0.5, -1), new T.Vector3(0, 0, 1))
  expect(behind.intersectObject(front)).toHaveLength(0)
  expect(shared.side).toBe(T.DoubleSide)
  expect(() => patch(root, '#fff', () => [0, 0, NaN])).toThrow(/finite/)
  const strip = patch(root, '#fff', (u, v) => [u, v, 0], 288, 4, 'front')
  expect(strip.surface(0.25, 0.75)).toEqual([0.25, 0.75, 0])
  expect(() => patch(root, '#fff', () => [0, 0, 0], 288, 128)).toThrow()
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
