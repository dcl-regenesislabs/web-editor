// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { renderModelPreview } from './model-preview'
import { modelStudio } from './model-studio'

vi.mock('./model-studio', () => ({ modelStudio: vi.fn(() => vi.fn()) }))

const { render } = vi.hoisted(() => ({ render: vi.fn<(_scene: THREE.Scene, camera: THREE.Camera) => void>() }))
vi.mock('three', async (real) => ({
  ...(await real<object>()),
  WebGLRenderer: class {
    setSize = vi.fn()
    render = render
    dispose = vi.fn()
  }
}))

beforeEach(() => {
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext() {
        return { drawImage: vi.fn(), fillText: vi.fn(), fillRect: vi.fn() }
      }
      async convertToBlob() {
        return new Blob(['jpeg'], { type: 'image/jpeg' })
      }
    }
  )
})

afterEach(() => {
  render.mockReset()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('shows the working surface from above as well as the low front and rear profiles', async () => {
  const model = new THREE.Group()
  model.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()))
  vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockResolvedValue({ scene: model, animations: [] } as unknown as Awaited<
    ReturnType<GLTFLoader['parseAsync']>
  >)
  const directions: THREE.Vector3[] = []
  render.mockImplementation((_scene, camera) => {
    directions.push(camera.getWorldDirection(new THREE.Vector3()))
  })
  await renderModelPreview(new ArrayBuffer(0), {})
  expect(directions).toHaveLength(4)
  expect(directions.some((d) => -d.y > Math.sin(THREE.MathUtils.degToRad(50)))).toBe(true)
  const low = directions.slice(0, 3).filter((d) => -d.y < 0.5)
  expect(low).toHaveLength(2)
  expect(low[0]!.dot(low[1]!)).toBeLessThan(0)
})

it('disposes detached colliders along with visible geometry and materials', async () => {
  const model = new THREE.Group()
  const visible = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  const hidden = new THREE.Mesh(
    new THREE.BoxGeometry(20, 20, 20),
    new THREE.MeshStandardMaterial({ map: new THREE.Texture() })
  )
  hidden.name = 'box_collider'
  model.add(visible, hidden)
  const disposals = [visible.geometry, visible.material, hidden.geometry, hidden.material, hidden.material.map!].map(
    (resource) => vi.spyOn(resource, 'dispose')
  )
  vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockResolvedValue({ scene: model, animations: [] } as unknown as Awaited<
    ReturnType<GLTFLoader['parseAsync']>
  >)
  await expect(renderModelPreview(new ArrayBuffer(0), {})).resolves.toMatchObject({
    mimeType: 'image/jpeg',
    width: 1536,
    height: 384
  })
  expect(hidden.parent).toBeNull()
  for (const dispose of disposals) expect(dispose).toHaveBeenCalledOnce()
  expect(vi.mocked(modelStudio).mock.results.at(-1)?.value).toHaveBeenCalledOnce()
})

it('shows the first animated clip from one fixed camera at three different times', async () => {
  const model = new THREE.Group()
  const limb = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  limb.name = 'Limb'
  model.add(limb)
  const clip = new THREE.AnimationClip('Stride', 1, [new THREE.NumberKeyframeTrack('Limb.position[y]', [0, 1], [0, 2])])
  vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockResolvedValue({
    scene: model,
    animations: [
      new THREE.AnimationClip('Idle', 1, [new THREE.NumberKeyframeTrack('Limb.position[y]', [0, 1], [0, 0])]),
      clip
    ]
  } as unknown as Awaited<ReturnType<GLTFLoader['parseAsync']>>)
  const frames: Array<{ y: number; camera: THREE.Vector3 }> = []
  render.mockImplementation((_scene, camera) => {
    frames.push({ y: limb.position.y, camera: camera.position.clone() })
  })
  const preview = await renderModelPreview(new ArrayBuffer(0), {})
  expect(preview.height).toBeGreaterThan(384)
  expect(frames.slice(0, 3).map((f) => f.y)).toEqual([0, 0, 0])
  expect(frames).toHaveLength(8)
  const motion = frames.slice(4, 7)
  expect(motion).toHaveLength(3)
  expect(new Set(motion.map((f) => f.y)).size).toBe(3)
  expect(motion.every((f) => f.camera.equals(motion[0]!.camera))).toBe(true)
})

it('frames a subtle resting motion and the full transformation together without leaking poses', async () => {
  const model = new THREE.Group()
  const child = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  child.name = 'Body'
  model.add(child)
  const animations = [
    new THREE.AnimationClip('Sleep', 1, [new THREE.NumberKeyframeTrack('Body.position[y]', [0, 1], [0, 0.1])]),
    new THREE.AnimationClip('Unfold', 2, [new THREE.NumberKeyframeTrack('Body.scale[x]', [0, 2], [1, 6])])
  ]
  vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockResolvedValue({
    scene: model, animations
  } as unknown as Awaited<ReturnType<GLTFLoader['parseAsync']>>)
  const frames: Array<{ y: number; x: number; camera: THREE.Vector3 }> = []
  render.mockImplementation((_scene, camera) => {
    frames.push({ y: child.position.y, x: child.scale.x, camera: camera.position.clone() })
  })
  const preview = await renderModelPreview(new ArrayBuffer(0), {})
  expect(preview).toMatchObject({ width: 1536, height: 648 })
  const poses = frames.slice(4)
  expect(poses).toHaveLength(6)
  expect(poses[2].y).toBeCloseTo(0.098)
  expect(poses[5].x).toBeCloseTo(5.9)
  expect(poses[5].y).toBe(0)
  expect(poses.every(f => f.camera.equals(poses[0].camera))).toBe(true)
  expect(child.scale.x).toBe(1)
})

it('fetches nothing a model names, even in a second JSON chunk the size check never read', async () => {
  const chunk = (json: string): number[] => {
    const text = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4))
    return [...new Uint8Array(new Uint32Array([text.length, 0x4e4f534a]).buffer), ...text]
  }
  const asset = { asset: { version: '2.0' } }
  const chunks = [
    ...chunk(JSON.stringify(asset)),
    ...chunk(JSON.stringify({ ...asset, buffers: [{ uri: 'https://example.invalid/beacon.bin', byteLength: 4 }], bufferViews: [{ buffer: 0, byteLength: 4 }],
      accessors: [{ bufferView: 0, componentType: 5126, count: 1, type: 'SCALAR' }], meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }], nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0 }))
  ]
  const glb = new Uint8Array([...new Uint8Array(new Uint32Array([0x46546c67, 2, 12 + chunks.length]).buffer), ...chunks])
  const fetched = vi.fn(async () => { throw new Error('went out') })
  vi.stubGlobal('fetch', fetched)
  await expect(renderModelPreview(glb.buffer, {})).rejects.toThrow()
  expect(fetched).not.toHaveBeenCalled()
})
