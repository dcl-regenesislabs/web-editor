import { Box3, FrontSide, Mesh, type MeshStandardMaterial, Group, Raycaster, Vector3 } from 'three'
import { beforeAll, expect, it, vi } from 'vitest'
import { atmosphere, isAtmosphereLayer } from './atmosphere'

beforeAll(() => {
  const ctx = new Proxy({}, { get: (_, key) => (key === 'canvas' ? { width: 4, height: 4 } : () => ({ addColorStop() {} })), set: () => true })
  vi.stubGlobal('OffscreenCanvas', class { getContext() { return ctx } })
})

const built = (options: object) => {
  const root = new Group()
  atmosphere(root, { size: [64, 96], zenith: '#101030', horizon: '#c05020', ...options })
  root.updateMatrixWorld(true)
  return root
}

it('surrounds the land without leaving it, and stays open to a camera outside', () => {
  const root = built({ mist: 0.5 })
  const { min, max } = new Box3().setFromObject(root)
  expect(max.x).toBeLessThanOrEqual(32)
  expect(max.z).toBeLessThanOrEqual(48)
  expect(min.x).toBeGreaterThanOrEqual(-32)
  root.traverse((node) => { if (node instanceof Mesh) expect((node.material as MeshStandardMaterial).side).toBe(FrontSide) })
  const inside = new Raycaster(new Vector3(3, 2, 5), new Vector3(1, 0.2, 0.3).normalize())
  expect(inside.intersectObject(root).at(-1)?.object.name).toBe('Sky')
  const above = new Raycaster(new Vector3(3, 200, 5), new Vector3(0, -1, 0))
  expect(above.intersectObject(root)).toEqual([])
})

it.each([[64, 96], [16, 16]])('covers raised corners and sides of a %d by %d game map', (width, depth) => {
  const sky = built({ size: [width, depth], rectangular: true, mist: 0 }).getObjectByName('Sky')!
  const w = width / 2 - 0.3, d = depth / 2 - 0.3
  for (const x of [-w, 0, w]) for (const z of [-d, 0, d]) {
    if (!x && !z) continue
    const ray = new Raycaster(new Vector3(x, 12, z), new Vector3(x, 0, z).normalize())
    const hit = ray.intersectObject(sky)[0]
    expect(hit).toBeDefined()
    expect(hit.distance).toBeLessThan(0.6)
  }
})

it('leaves the air clear without mist and refuses values it cannot draw', () => {
  expect(built({ mist: 0 }).children.map((c) => c.name)).toEqual(['Sky'])
  expect(() => built({ mist: 2 })).toThrow('mist')
  expect(() => built({ zenith: 'red' })).toThrow('#rrggbb')
})

it('identifies sky and mist meshes even if a model renames them', () => {
  const sky = built({ mist: 0.5 })
  for (const layer of sky.children) {
    layer.name = ''
    expect(isAtmosphereLayer(layer)).toBe(true)
  }
  const prop = new Mesh()
  prop.name = 'Sky'
  expect(isAtmosphereLayer(prop)).toBe(false)
})

it('never cuts a layer of mist off in a hard line, also for a player outside it', () => {
  const root = built({ mist: 0.7 })
  const layer = root.getObjectByName('Mist 1')!
  const look = (degrees: number) => {
    const turn = (degrees * Math.PI) / 180
    return new Raycaster(new Vector3(0, 1.6, -40), new Vector3(Math.sin(turn), 0, Math.cos(turn))).intersectObject(layer)
  }
  let changes = 0
  for (let degrees = -80, before = look(-80); degrees <= 80; degrees += 0.1) {
    const now = look(degrees)
    if (now.length !== before.length) {
      changes++
      const [more, fewer] = now.length > before.length ? [now, before] : [before, now]
      const faces = new Set(fewer.map((hit) => Math.floor(hit.faceIndex! / 2)))
      for (const hit of more.filter((h) => !faces.has(Math.floor(h.faceIndex! / 2)))) expect(Math.min(hit.uv!.x, 1 - hit.uv!.x)).toBeLessThan(0.1)
    }
    before = now
  }
  expect(changes).toBeGreaterThan(1)
})
