// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { renderModelPreview } from './model-preview'
import { modelStudio } from './model-studio'

vi.mock('./model-studio', () => ({ modelStudio: vi.fn(() => vi.fn()) }))

const { render } = vi.hoisted(() => ({ render: vi.fn<(_scene: THREE.Scene, camera: THREE.Camera) => void>() }))
vi.mock('three', async (real) => ({ ...(await real<object>()), WebGLRenderer: class {
  setSize = vi.fn()
  render = render
  dispose = vi.fn()
} }))

beforeEach(() => {
  vi.stubGlobal('OffscreenCanvas', class {
    getContext() { return { drawImage: vi.fn() } }
    async convertToBlob() { return new Blob(['jpeg'], { type: 'image/jpeg' }) }
  })
})

afterEach(() => { render.mockReset(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it('shows the working surface from above as well as the low front and rear profiles', async () => {
  const model = new THREE.Group()
  model.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()))
  vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockResolvedValue({ scene: model } as unknown as Awaited<ReturnType<GLTFLoader['parseAsync']>>)
  const directions: THREE.Vector3[] = []
  render.mockImplementation((_scene, camera) => { directions.push(camera.getWorldDirection(new THREE.Vector3())) })
  await renderModelPreview(new ArrayBuffer(0), {})
  expect(directions).toHaveLength(3)
  expect(directions.some(d => -d.y > Math.sin(THREE.MathUtils.degToRad(50)))).toBe(true)
  const low = directions.filter(d => -d.y < 0.5)
  expect(low).toHaveLength(2)
  expect(low[0]!.dot(low[1]!)).toBeLessThan(0)
})

it('disposes detached colliders along with visible geometry and materials', async () => {
  const model = new THREE.Group()
  const visible = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())
  const hidden = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshStandardMaterial({ map: new THREE.Texture() }))
  hidden.name = 'box_collider'
  model.add(visible, hidden)
  const disposals = [visible.geometry, visible.material, hidden.geometry, hidden.material, hidden.material.map!].map((resource) => vi.spyOn(resource, 'dispose'))
  vi.spyOn(GLTFLoader.prototype, 'parseAsync').mockResolvedValue({ scene: model } as unknown as Awaited<ReturnType<GLTFLoader['parseAsync']>>)
  await expect(renderModelPreview(new ArrayBuffer(0), {})).resolves.toMatchObject({ mimeType: 'image/jpeg', width: 1152, height: 384 })
  expect(hidden.parent).toBeNull()
  for (const dispose of disposals) expect(dispose).toHaveBeenCalledOnce()
  expect(vi.mocked(modelStudio).mock.results.at(-1)?.value).toHaveBeenCalledOnce()
})
