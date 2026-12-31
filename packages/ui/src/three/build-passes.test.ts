// @vitest-environment happy-dom
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { checkCanvasSize, modelCanvas, mergeParts, mergeStatic, packPaint, partNamer, singleSided, stripVertexColors, toSceneAxes } from './build-passes'
import { grainUVs, libraryGeometry, libraryProjection } from './library-glb'
import { metresPerTile } from './materials'
import { keepUVs } from './model-geometry'

describe('a model build', () => {
  it('reuses private vertex buffers during axis conversion and mirrors shared data only once', () => {
    const part = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, 1, 0.1))
    const positions = part.geometry.getAttribute('position').array
    const panel = new THREE.PlaneGeometry(2, 2)
    const face = new THREE.Mesh(panel)
    const line = new THREE.Line(panel)
    const other = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', panel.getAttribute('position')))
    toSceneAxes(new THREE.Group().add(part, face, line, other), [])
    expect(part.geometry.getAttribute('position').array).toBe(positions)
    for (const node of [face, line, other]) expect(node.geometry.getAttribute('position').getX(0)).toBe(1)
    expect(Array.from(face.geometry.index!.array)).toEqual([0, 1, 2, 2, 1, 3])
    expect(Array.from(line.geometry.index!.array)).toEqual([0, 2, 1, 2, 3, 1])
  })

  it('bakes shared mirrored geometry once without exhausting the script vertex budget', () => {
    const root = new THREE.Group()
    const tile = new THREE.PlaneGeometry(1, 1)
    const material = new THREE.MeshStandardMaterial()
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(tile, material)
      m.position.x = 2 * i
      m.scale.x = i % 2 ? -1 : 1
      root.add(m)
    }
    const clone = vi.spyOn(tile, 'clone')
    mergeStatic(root, [])
    expect(root.children).toHaveLength(1)
    const out = (root.children[0] as THREE.Mesh<THREE.BufferGeometry>).geometry
    const p = out.getAttribute('position'), indices = out.index!
    expect(p.count).toBe(32)
    for (let i = 0; i < indices.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(p, indices.getX(i + j)))
      expect(new THREE.Triangle(a, b, c).getNormal(new THREE.Vector3()).z).toBe(1)
      expect(a.x).toBeCloseTo(Math.floor(i / 6) * 2 + (i % 12 < 6 ? -0.5 : 0.5))
    }
    expect(clone).not.toHaveBeenCalled()
  })

  it('combines repeated face groups by paint after transforming mirrored parts', () => {
    const root = new THREE.Group()
    const paints: THREE.Material[] = [0xff0000, 0x00ff00, 0x0000ff].map(color => new THREE.MeshStandardMaterial({ color }))
    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), [paints[i % 2], paints[2]])
      mesh.geometry.addGroup(0, 3, 0)
      mesh.geometry.addGroup(3, 3, 1)
      mesh.position.x = i * 2
      mesh.scale.x = i % 2 ? -1 : 1
      root.add(mesh)
    }
    mergeStatic(root, [])
    expect(root.children).toHaveLength(1)
    const { geometry, material } = root.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material[]>
    expect(geometry.groups).toHaveLength(3)
    expect(geometry.index?.count).toBe(36)
    const seen: number[][] = [[], [], []]
    for (const { start, count, materialIndex } of geometry.groups) {
      for (let i = start; i < start + count; i += 3) {
        const [a, b, c] = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(
          geometry.getAttribute('position'), geometry.index!.getX(i + j)))
        const face = new THREE.Triangle(a, b, c)
        expect(face.getNormal(new THREE.Vector3()).z).toBe(1)
        seen[paints.indexOf(material[materialIndex!])].push(Math.floor((face.getMidpoint(new THREE.Vector3()).x + 1) / 2))
      }
    }
    expect(seen).toEqual([[0, 2, 4], [1, 3, 5], [0, 1, 2, 3, 4, 5]])
  })

  it('leaves partial or transparent face groups separate', () => {
    const root = new THREE.Group()
    for (let i = 0; i < 10; i++) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), [new THREE.MeshStandardMaterial({ transparent: i < 5 })])
      mesh.geometry.addGroup(0, i < 5 ? 6 : 3, 0)
      root.add(mesh)
    }
    mergeStatic(root, [])
    expect(root.children).toHaveLength(10)
  })

  it('merges compatible static paints below the material limit without splitting shared geometry', () => {
    const root = new THREE.Group()
    const parts = Array.from({ length: 5 }, (_, i) =>
      new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color: 0x113344 * (i + 1) })))
    const spare = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
    const copy = spare.clone()
    const gloss = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ roughness: 0.1 }))
    root.add(...parts, spare, copy, gloss)
    packPaint(root, [])
    mergeStatic(root, [])
    expect(root.children).toHaveLength(4)
    expect(parts[0].material.map).toBeInstanceOf(THREE.DataTexture)
    expect(spare.geometry).toBe(copy.geometry)
    expect(spare.material.map).toBeNull()
    expect(gloss.material.map).toBeNull()
  })

  it('avoids widening 16-bit indices or adding a texture to save just one draw', () => {
    const root = new THREE.Group()
    const red = new THREE.MeshStandardMaterial({ color: 0xff0000 })
    const blue = new THREE.MeshStandardMaterial({ color: 0x0000ff })
    for (let i = 0; i < 10; i++) root.add(new THREE.Mesh(new THREE.BoxGeometry(), i < 5 ? red : blue))
    packPaint(root, [])
    expect((root.children[0] as THREE.Mesh).material).toBe(red)

    const panels = Array.from({ length: 5 }, (_, color) => new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1, 120, 120), new THREE.MeshStandardMaterial({ color })))
    root.clear().add(...panels)
    packPaint(root, [])
    expect(panels.every(mesh => mesh.material.map === null)).toBe(true)
  })

  it('leaves the palette out when the model has no spare texture slot', () => {
    const root = new THREE.Group()
    const parts = Array.from({ length: 5 }, (_, color) =>
      new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ color })))
    root.add(...parts)
    for (let i = 0; i < 8; i++) root.add(new THREE.Mesh(new THREE.BoxGeometry(),
      new THREE.MeshStandardMaterial({ map: new THREE.Texture(), normalMap: new THREE.Texture() })))
    packPaint(root, [])
    expect(parts[0].material.map).toBeNull()
  })

  it('packs solid colors on static and moving parts without changing their pivots or shared geometry', () => {
    const root = new THREE.Group()
    const shape = new THREE.BoxGeometry()
    const paints = Array.from({ length: 42 }, (_, i) => 0x956134 + 163 * i)
    const parts = paints.map(color => new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color })))
    const moving = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: '#550033' }))
    moving.name = 'Wheel'
    const stripe = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ color: '#ff6622' }))
    moving.add(stripe)
    const pane = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ transparent: true }))
    const tile = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ map: new THREE.Texture() }))
    const clips = [new THREE.AnimationClip('Roll', 1, [new THREE.NumberKeyframeTrack('Wheel.rotation[x]', [0, 1], [0, 1])])]
    root.add(...parts.slice(0, 3))
    packPaint(root, clips)
    expect(parts[0].material.map).toBeNull()
    root.add(...parts.slice(3), pane, tile, moving)
    packPaint(root, clips)
    expect(new Set(parts.map(m => m.material)).size).toBe(1)
    expect(parts.map(mesh => {
      const { data, width, height } = (mesh.material.map as THREE.DataTexture).image
      const uv = mesh.geometry.getAttribute('uv')
      const i = (Math.floor(uv.getY(0) * height) * width + Math.floor(uv.getX(0) * width)) * 4
      return (data[i] << 16) | (data[i + 1] << 8) | data[i + 2]
    })).toEqual(paints)
    expect(pane.geometry).toBe(shape)
    expect(tile.geometry).toBe(shape)
    expect(moving.geometry).toBe(shape)
    expect(moving.material.color.getHex()).toBe(0x550033)
    expect(stripe.material).toBe(parts[0].material)
    mergeStatic(root, clips)
    expect(stripe.parent).toBe(moving)
    expect(root.children).toHaveLength(4)
  })

  it('keeps the dimensions used to draw a sign and resamples its entire face for delivery', () => {
    const drawImage = vi.fn()
    vi.stubGlobal('OffscreenCanvas', class {
      constructor(public width: number, public height: number) {}
      getContext() { return { drawImage } }
      transferToImageBitmap() { return { width: this.width, height: this.height, close: vi.fn() } }
    })
    onTestFinished(() => { vi.unstubAllGlobals() })
    const canvas = modelCanvas()
    const sign = canvas.create(1024, 192)
    expect(sign.height).toBe(192)
    canvas.finish()
    expect(sign.height).toBe(256)
    expect(drawImage).toHaveBeenCalledWith(expect.objectContaining({ width: 1024, height: 192 }), 0, 0, 1024, 256)
  })

  it('takes only power-of-two canvas sides up to 1024', () => {
    expect(() => checkCanvasSize(1024, 512)).not.toThrow()
    for (const [w, h] of [[300, 128], [2048, 512], [256, 0], [128.5, 128]]) expect(() => checkCanvasSize(w, h)).toThrow(/power of two up to 1024/)
  })

  it('caps both dimensions and the combined pixels of each high-detail build', () => {
    vi.stubGlobal('OffscreenCanvas', class {})
    onTestFinished(() => { vi.unstubAllGlobals() })
    const canvas = modelCanvas('high').create
    expect(() => canvas(8192, 128)).toThrow('power of two up to 4096')
    expect(() => canvas(2048, 300.5)).toThrow()
    canvas(4096, 4096)
    canvas(4096, 4096)
    expect(() => canvas(1, 1)).toThrow('32 megapixels')
    expect(() => modelCanvas('high').create(4096, 2048)).not.toThrow()
    expect(() => modelCanvas().create(4096, 2048)).toThrow('1024')
  })

  it('merges indexed and non-indexed parts, and names the attributes when parts cannot merge', () => {
    const rounded = new RoundedBoxGeometry()
    const box = new THREE.BoxGeometry()
    const merged = mergeParts([rounded, box])
    expect(merged.getAttribute('position').count).toBe(rounded.getAttribute('position').count + box.getIndex()!.count)
    const bare = new THREE.BoxGeometry().deleteAttribute('uv')
    expect(() => mergeParts([box, bare])).toThrow(/mergeGeometries: parts have different attributes \(part 0: normal, position, uv; part 1: normal, position\)/)
  })

  it('exports the authored grain scale of grain-mapped parts merged into one oak board', async () => {
    const base = grainUVs(new THREE.BoxGeometry(0.62, 0.05, 0.46), 'y', 0.25)
    const rim = grainUVs(new THREE.BoxGeometry(0.62, 0.01, 0.03), 'y', 0.25).translate(0, 0.03, 0.21)
    const board = new THREE.Mesh(mergeParts([base, rim]), new THREE.MeshStandardMaterial())
    const root = new THREE.Group().add(board)
    toSceneAxes(root, [])
    board.geometry = libraryGeometry(board.geometry, board.matrixWorld, metresPerTile('white-oak'))
    const glb = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().parseAsync(glb as ArrayBuffer, '')
    const mesh = scene.getObjectByProperty('type', 'Mesh') as THREE.Mesh<THREE.BufferGeometry>
    const { normal, uv, position } = mesh.geometry.attributes
    const topU: number[] = []
    for (let i = 0; i < position.count; i++) {
      if (normal.getY(i) > 0.99 && position.getY(i) < 0.026) topU.push(uv.getX(i))
    }
    expect(Math.max(...topU) - Math.min(...topU)).toBeCloseTo(0.62 / 0.25)
  })

  it('drops vertex and instance colours and says so', () => {
    const geometry = new THREE.BoxGeometry()
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(geometry.getAttribute('position').count * 3), 3))
    const instanced = new THREE.InstancedMesh(new THREE.BoxGeometry(), undefined, 2)
    instanced.setColorAt(0, new THREE.Color('red'))
    const root = new THREE.Group().add(new THREE.Mesh(geometry), instanced, new THREE.Mesh(new THREE.BoxGeometry()))
    expect(stripVertexColors(root)).toEqual([expect.stringMatching(/^Removed vertex colours from 2 parts/)])
    expect(geometry.getAttribute('color')).toBeUndefined()
    expect(instanced.instanceColor).toBeNull()
  })

  it('preserves a point-sampled atlas swatch while reflecting physical grain on both sides', async () => {
    const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })
    const root = new THREE.Group()
    const swatch = keepUVs(new THREE.PlaneGeometry())
    const point = swatch.getAttribute('uv')
    for (let i = 0; i < point.count; i++) point.setXY(i, 0.02, 0.02)
    const grain = grainUVs(new THREE.PlaneGeometry(0.125, 0.5).translate(0.3125, 0.5, 0), 'y')
    root.add(new THREE.Mesh(swatch, material), new THREE.Mesh(grain.translate(2, 0, 0), material))
    toSceneAxes(root, [])
    singleSided(root)
    mergeStatic(root, [], 2)
    const glb = await new GLTFExporter().parseAsync(root, { binary: true })
    const { scene } = await new GLTFLoader().parseAsync(glb as ArrayBuffer, '')
    const mesh = scene.getObjectByProperty('type', 'Mesh') as THREE.Mesh<THREE.BufferGeometry>
    const { position, normal, uv } = mesh.geometry.attributes
    expect(position.count).toBe(20)
    for (let i = 0; i < position.count; i++) {
      if (position.getX(i) > -1) {
        expect(uv.getX(i)).toBeCloseTo(0.02)
        expect(uv.getY(i)).toBeCloseTo(0.02)
      } else {
        const originalU = -position.getX(i) - 2
        const expectedU = normal.getZ(i) > 0 ? 1 - originalU : 0.375 + originalU
        expect(uv.getX(i)).toBeCloseTo(expectedU)
      }
    }
  })

  it('gives a double-sided part a one-sided back copy and turns a back-sided part around', () => {
    const plane = new THREE.PlaneGeometry()
    const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide })
    const card = new THREE.Mesh(plane, material)
    card.position.set(1, 2, 3)
    const inside = new THREE.Mesh(plane, new THREE.MeshStandardMaterial({ side: THREE.BackSide }))
    singleSided(new THREE.Group().add(card, inside))
    const [back] = card.children
    expect(back).toBeInstanceOf(THREE.Mesh)
    expect(back.getWorldPosition(new THREE.Vector3()).toArray()).toEqual([1, 2, 3])
    for (const mesh of [back, inside] as THREE.Mesh[]) {
      expect([...(mesh.geometry.index?.array ?? [])].slice(0, 3)).toEqual([0, 1, 2])
      expect(mesh.geometry.getAttribute('normal').getZ(0)).toBe(-1)
      expect(sidesOf(mesh)).toEqual([THREE.FrontSide])
    }
    expect([...(plane.index?.array ?? [])].slice(0, 3)).toEqual([0, 2, 1])
    expect(material.side).toBe(THREE.FrontSide)
  })

  it('mirrors u on the back copy of a double-sided part, so text reads forward from behind', () => {
    const sign = new THREE.PlaneGeometry()
    sign.computeTangents()
    // an atlas cell, to show the flip stays inside the part's own u range
    const cell = new THREE.PlaneGeometry().toNonIndexed()
    const cellUv = cell.getAttribute('uv')
    for (let i = 0; i < cellUv.count; i++) cellUv.setX(i, 0.25 + cellUv.getX(i) * 0.25)
    const material = new THREE.MeshStandardMaterial({ map: new THREE.Texture(), side: THREE.DoubleSide })
    const front = new THREE.Mesh(sign, material)
    const atlas = new THREE.Mesh(cell, material)
    const inside = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({ side: THREE.BackSide }))
    singleSided(new THREE.Group().add(front, atlas, inside))
    const back = (front.children[0] as THREE.Mesh).geometry
    const [u, backU] = [sign, back].map((g) => g.getAttribute('uv'))
    expect(u.getX(0)).toBe(0)
    expect(backU.getX(0)).toBe(1)
    for (let i = 0; i < u.count; i++) {
      expect(backU.getX(i)).toBeCloseTo(1 - u.getX(i))
      expect(backU.getY(i)).toBe(u.getY(i))
      expect(back.getAttribute('normal').getZ(i)).toBe(-1)
      expect(back.getAttribute('tangent').getX(i)).toBe(-sign.getAttribute('tangent').getX(i))
      expect(back.getAttribute('tangent').getW(i)).toBe(sign.getAttribute('tangent').getW(i))
    }
    // the face still points the way its normal does: (b - a) × (c - a) along -z
    const [a, b, c] = [...(back.index?.array ?? [])].slice(0, 3).map((i) => new THREE.Vector3().fromBufferAttribute(back.getAttribute('position'), i))
    expect(b.sub(a).cross(c.sub(a)).z).toBeLessThan(0)
    const atlasBack = (atlas.children[0] as THREE.Mesh).geometry.getAttribute('uv')
    for (let i = 0; i < cellUv.count; i++) expect(atlasBack.getX(i)).toBeCloseTo(0.75 - cellUv.getX(i))
    expect(inside.geometry.getAttribute('uv').getX(0)).toBe(0)
  })

  it('names unnamed parts <Model>_PartNN, keeps the script\'s names and never makes a collider name', () => {
    const namer = partNamer('gate_collider')
    const pivot = namer.name(new THREE.Group())
    const door = Object.assign(new THREE.Mesh(), { name: 'Door' })
    const root = new THREE.Group().add(Object.assign(new THREE.Group(), { name: pivot }).add(new THREE.Mesh()), door,
      Object.assign(new THREE.Mesh(), { name: 'GateCollider_Part02' }))
    namer.nameAll(root)
    expect(pivot).toBe('GateCollider_Part01')
    expect(root.name).toBe('')
    expect(root.children.map((node) => node.name)).toEqual(['GateCollider_Part01', 'Door', 'GateCollider_Part02'])
    expect(root.children[0].children[0].name).toBe('GateCollider_Part03')
  })

  it('merges five or more static unnamed parts sharing a material, in place, and leaves the rest', () => {
    const material = new THREE.MeshStandardMaterial()
    const box = new THREE.BoxGeometry()
    const root = new THREE.Group()
    root.position.set(0, 1, 0)
    const parts = [0, 1, 2, 3, 4].map((x) => {
      const part = new THREE.Mesh(box, material)
      part.position.x = x * 2
      return part
    })
    parts[1].scale.set(-1, 1, 1)
    const knob = Object.assign(new THREE.Mesh(box, new THREE.MeshBasicMaterial()), { name: 'Knob' })
    knob.position.y = 1
    parts[1].add(knob)
    const wheel = Object.assign(new THREE.Mesh(box, material), { name: 'Wheel' })
    const few = new THREE.MeshBasicMaterial()
    const other = [0, 1, 2, 3].map(() => new THREE.Mesh(box, few))
    const group = new THREE.Group().add(...parts)
    root.add(group, wheel, ...other)
    const clip = new THREE.AnimationClip('Spin', 1, [new THREE.NumberKeyframeTrack('Wheel.position[x]', [0], [0])])
    root.updateMatrixWorld(true)
    const before = new THREE.Box3().setFromObject(root)
    mergeStatic(root, [clip])
    const merged = root.children.at(-1) as THREE.Mesh
    expect(root.children.map((node) => node.uuid)).toEqual([group, wheel, ...other, merged].map((node) => node.uuid))
    expect(merged.geometry.getAttribute('position').count).toBe(5 * box.getAttribute('position').count)
    expect(new THREE.Box3().setFromObject(root)).toEqual(before)
    expect(group.children).toEqual([knob])
    expect(knob.getWorldPosition(new THREE.Vector3()).toArray()).toEqual([2, 2, 0])
    // every face still faces the way its normals say
    const { position, normal } = merged.geometry.attributes
    const index = merged.geometry.index?.array ?? []
    const [a, b, c, n] = [0, 1, 2, 3].map(() => new THREE.Vector3())
    for (let i = 0; i < index.length; i += 3) {
      a.fromBufferAttribute(position, index[i]); b.fromBufferAttribute(position, index[i + 1]); c.fromBufferAttribute(position, index[i + 2])
      expect(n.subVectors(c, b).cross(a.clone().sub(b)).dot(new THREE.Vector3().fromBufferAttribute(normal, index[i]))).toBeGreaterThan(0)
    }
  })
  it('exports a model whose +x is the scene\'s east and +z its north, with a plane\'s face still reading forward and shared skeletons and tracks turned once', async () => {
    const east = Object.assign(new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.2)), { name: 'East' })
    east.position.set(1, 0, 0)
    const sign = Object.assign(new THREE.Mesh(new THREE.PlaneGeometry()), { name: 'Sign' })
    sign.position.set(0, 0, 1)
    const root = new THREE.Group().add(east, sign)
    const clip = new THREE.AnimationClip('Slide', 1, [new THREE.VectorKeyframeTrack('East.position', [0, 1], [1, 0, 0, 2, 0, 0])])
    const bone = new THREE.Bone()
    const skeleton = new THREE.Skeleton([bone], [new THREE.Matrix4().makeTranslation(1, 0, 0)])
    const skinned = [0, 1].map(() => new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()))
    for (const mesh of skinned) mesh.bind(skeleton, new THREE.Matrix4())
    const values = new Float32Array([1, 0, 0])
    const echoes = ['A', 'B'].map((name) => Object.assign(new THREE.VectorKeyframeTrack(`${name}.position`, [0], [0, 0, 0]), { values }))
    toSceneAxes(new THREE.Group().add(bone, ...skinned), [new THREE.AnimationClip('Echo', 1, echoes)])
    expect(new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[0]).x).toBe(-1)
    expect(values[0]).toBe(-1)
    toSceneAxes(root, [clip])
    const glb = await new GLTFExporter().parseAsync(root, { binary: true, animations: [clip] })
    const gltf = await new GLTFLoader().parseAsync(glb as ArrayBuffer, '')
    gltf.scene.updateMatrixWorld(true)
    // Decentraland places glTF with x negated: scene = (-x, y, z)
    const inScene = (v: THREE.Vector3): number[] => [0 - v.x, v.y, v.z]
    const at = (name: string): number[] => inScene(gltf.scene.getObjectByName(name)?.getWorldPosition(new THREE.Vector3()) ?? new THREE.Vector3())
    expect(at('East')).toEqual([1, 0, 0])
    expect(at('Sign')).toEqual([0, 0, 1])
    expect(gltf.animations[0].tracks[0].values[3]).toBe(-2)
    const plane = gltf.scene.getObjectByName('Sign') as THREE.Mesh
    const { position, uv } = plane.geometry.attributes
    const [i, j, k] = plane.geometry.index?.array ?? [0, 1, 2]
    const [a, b, c] = [i, j, k].map((n) => new THREE.Vector3().fromBufferAttribute(position, n))
    const [ua, ub, uc] = [i, j, k].map((n) => new THREE.Vector2(uv.getX(n), uv.getY(n)))
    const front = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a))
    // its front, by winding, faces the scene's north
    expect(Math.sign(front.z)).toBe(1)
    // u runs to the right and v up as seen from the front, in the glTF's own right-handed frame
    const e1 = new THREE.Vector3().subVectors(b, a), e2 = new THREE.Vector3().subVectors(c, a)
    const [du1, dv1, du2, dv2] = [ub.x - ua.x, ub.y - ua.y, uc.x - ua.x, uc.y - ua.y]
    const r = 1 / (du1 * dv2 - du2 * dv1)
    const alongU = e1.clone().multiplyScalar(dv2 * r).addScaledVector(e2, -dv1 * r)
    const alongV = e2.clone().multiplyScalar(du1 * r).addScaledVector(e1, -du2 * r)
    expect(alongU.clone().cross(alongV).dot(front)).toBeGreaterThan(0)
  })
})

const sidesOf = (mesh: THREE.Mesh): THREE.Side[] => [mesh.material].flat().map((m) => m.side)

it('shares mapped bark across rotated clones but keeps projected grains distinct', () => {
  const tree = new THREE.Group()
  const bark = new THREE.MeshStandardMaterial()
  const limb = keepUVs(new THREE.CylinderGeometry(0.1, 0.2, 2))
  tree.add(new THREE.Mesh(limb,bark),new THREE.Mesh(limb,bark))
  tree.children[1].rotation.z = 0.7
  mergeStatic(tree, [], 2)
  expect(tree.children).toHaveLength(1)
  const branch = tree.children[0]
  if (!(branch instanceof THREE.Mesh)) throw Error('Missing branches')
  expect(branch.geometry.userData.keepUVs).toBe(true)
  const project = libraryProjection()
  const world = new THREE.Matrix4(), turned = world.clone().makeRotationY(0.4).scale(new THREE.Vector3(2, 1.6, 2))
  const mapped = project(branch.geometry, world, 1)
  expect(project(branch.geometry, turned, 2)).toBe(mapped)
  expect(mapped.getAttribute('tangent').count).toBe(mapped.getAttribute('position').count)
  const box = new THREE.BoxGeometry()
  const projected = project(box, world, 1)
  expect(project(box, world.clone().setPosition(3, 0, 1), 1)).toBe(projected)
  expect(project(box, turned, 1)).not.toBe(projected)
  expect(project(box, world, 2)).not.toBe(projected)
})
