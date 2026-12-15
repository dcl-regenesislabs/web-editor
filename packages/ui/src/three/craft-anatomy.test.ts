import * as T from 'three'
import { expect, it, vi } from 'vitest'
import { toSceneAxes } from './build-passes'
import { craft, prepareCraft } from './craft'

class Canvas {
  constructor(
    readonly width: number,
    readonly height: number
  ) {}
  get canvas() {
    return this
  }
  getContext() {
    return this
  }
  drawImage() {}
  createImageData(w: number, h: number) {
    return { data: new Uint8ClampedArray(w * h * 4) }
  }
  putImageData() {}
}

it('packs distinct painted coats across pivots without detaching the skeleton or changing the UV source', () => {
  vi.stubGlobal('OffscreenCanvas', Canvas)
  try {
    const root = new T.Group(),
      clips: T.AnimationClip[] = []
    const { group, coat, loop, spine, portrait, trunk, paws } = craft(root, clips)
    const body = trunk(root, 0.7, { fur: 0x403425, bib: 0xffffff, spots: 0x331100 })
    const feet = paws(body, { stocking: 0x111111, socks: 0xffffff })
    const head = portrait(root, body.head, 0.18, {
      fur: 0x524830,
      ear: 'tuft',
      whiskers: true,
      brows: 0x654022,
      chin: 0xffffff
    })
    expect(feet).toHaveLength(4)
    expect(head.position.toArray()).toEqual(body.head)
    expect(head.ears[0].position.x).toBe(-head.ears[1].position.x)
    const tail = group(root)
    const [x, y, z] = body.tail
    const path: T.Vector3Tuple[] = [
      [x, y, z],
      [x, y, z + 0.15],
      [x, y - 0.1, z + 0.27],
      [x, y - 0.2, z + 0.34]
    ]
    const tuft = coat(
      tail,
      [0x221100, 0xffffff],
      path.map((p) => [...p, 0.045])
    )
    const uv = tuft.geometry.getAttribute('uv')
    const sway = spine(tail, path, 10)
    loop('Watch', 2, (t) => {
      head.rotation.y = 0.3 * Math.sin(t)
      sway(t)
    })
    toSceneAxes(root, clips)
    const result = prepareCraft(root, clips)
    const materials = new Set<T.Material>()
    let skins = 0
    result.traverse((node) => {
      if (!(node instanceof T.Mesh)) return
      if (node instanceof T.SkinnedMesh) skins++
      materials.add(node.material)
      if (!node.material.normalMap) return
      const coords = node.geometry.getAttribute('uv')
      expect(coords).not.toBe(uv)
      expect(node.material.map.image.width).toBeLessThanOrEqual(1024)
      expect(node.material.map.image.height).toBeLessThanOrEqual(1024)
      for (const n of coords.array) if (!(n >= 0 && n <= 1)) throw Error('Atlas bleed')
    })
    expect(skins).toBeGreaterThan(0)
    expect(materials.size).toBeLessThanOrEqual(16)
    expect(clips[0].tracks.length).toBeGreaterThan(1)
    expect(() => trunk(root, -2, { fur: 0 })).toThrow()
  } finally {
    vi.unstubAllGlobals()
  }
})

it('keeps atlas dimensions a power of two and isolates the tiles after handedness conversion', () => {
  vi.stubGlobal('OffscreenCanvas', Canvas)
  try {
    const root = new T.Group()
    const { coat } = craft(root, [])
    const parts = [0x123456, 0x0f0111, 0xff22aa].map((c) =>
      coat(root, c, [
        [0, 0, 0, 0.12],
        [0, 0.08, 0.6, 0.07],
        [0, 0.1, 0.8, 0.01]
      ])
    )
    toSceneAxes(root, [])
    prepareCraft(root, [])
    expect(new Set(parts.map((p) => p.material)).size).toBe(1)
    const material = parts[0].material
    if (!(material instanceof T.MeshStandardMaterial)) throw Error('Missing atlas')
    expect(material.map?.image.width).toBe(1024)
    expect(material.normalMap?.image.width).toBe(512)
    expect(material.roughnessMap?.image.height).toBe(128)
    for (const [i, part] of parts.entries()) {
      const uv = part.geometry.getAttribute('uv')
      for (let j = 0; j < uv.count; j++)
        if (Math.floor(uv.getX(j) * 4) !== i) throw Error('Marking crossed a tile edge')
    }
  } finally {
    vi.unstubAllGlobals()
  }
})

it('plants diagonal pairs, lifts the opposite paws and blends the gait back to rest', () => {
  vi.stubGlobal('OffscreenCanvas', Canvas)
  try {
    const root = new T.Group(),
      clips: T.AnimationClip[] = []
    const { trunk, gait, loop } = craft(root, clips)
    const body = trunk(root, 0.72, { fur: 0x112211 })
    const trot = gait(body, { stance: 0.5 })
    const places = () => trot.feet.map((p) => p.getWorldPosition(new T.Vector3()))
    const start = places()
    trot(Math.PI * 0.5)
    const active = places()
    for (const i of [0, 3]) expect(active[i].y).toBeCloseTo(0, 5)
    for (const i of [1, 2]) expect(active[i].y).toBeCloseTo(0.72 * 0.11, 5)
    trot(Math.PI * 0.5, 0)
    places().forEach((p, i) => expect(p.distanceTo(start[i])).toBeLessThan(1e-6))
    loop('Trot', 0.7, trot)
    expect(clips[0].tracks.length).toBeGreaterThanOrEqual(12)
    toSceneAxes(root, clips)
    const result = prepareCraft(root, clips)
    const skins = result.children.filter((o): o is T.SkinnedMesh => o instanceof T.SkinnedMesh)
    expect(skins).toHaveLength(4)
    for (const skin of skins) {
      expect(skin.skeleton.bones).toHaveLength(4)
      const weights = skin.geometry.getAttribute('skinWeight')
      for (let i = 0; i < weights.count; i += 10) expect(weights.getX(i) + weights.getY(i)).toBeCloseTo(1)
    }
    const mixer = new T.AnimationMixer(result)
    mixer.clipAction(clips[0]).play()
    mixer.update(0.175)
    expect(places()[1].y).toBeCloseTo(0.72 * 0.11, 4)
  } finally {
    vi.unstubAllGlobals()
  }
})
