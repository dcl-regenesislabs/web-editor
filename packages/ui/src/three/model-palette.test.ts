import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { mergeStatic, toSceneAxes } from './build-passes'
import { palette } from './model-palette'

const rows: string[] = []
beforeEach(() => {
  rows.length = 0
  vi.stubGlobal('OffscreenCanvas', class {
    constructor(public width: number, public height: number) {}
    getContext() {
      return { fillStyle: '', fillRect(_x: number, y: number) { rows[y] = this.fillStyle } }
    }
  })
})
afterEach(() => vi.unstubAllGlobals())

it('keeps the selected colors and original geometry through scene-axis conversion and static merging', () => {
  const paint = palette(['#a74835', 0xc39b6b, new THREE.Color('#287b70')], { roughness: 0.8, metalness: 0.12 })
  const original = new THREE.BoxGeometry()
  const originalUV = original.getAttribute('uv').array.slice()
  const first = paint.swatch(original, 0)
  const last = paint.swatch(original, 2)
  expect(first.getAttribute('position').array).toEqual(original.getAttribute('position').array)
  expect(last.index?.array).toEqual(original.index?.array)
  expect(original.getAttribute('uv').array).toEqual(originalUV)
  expect(paint.material).toMatchObject({ roughness: 0.8, metalness: 0.12 })
  const map = paint.material.map!
  expect(map.image).toMatchObject({ width: 1, height: 4 })
  expect(map).toMatchObject({ flipY: false, colorSpace: THREE.SRGBColorSpace, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })

  const root = new THREE.Group().add(new THREE.Mesh(first, paint.material), new THREE.Mesh(last, paint.material))
  toSceneAxes(root, [])
  mergeStatic(root, [], 2)
  expect(root.children).toHaveLength(1)
  const merged = root.children[0] as THREE.Mesh<THREE.BufferGeometry>
  expect(merged.material).toBe(paint.material)
  const uv = merged.geometry.getAttribute('uv')
  expect(new Set(Array.from({ length: uv.count }, (_, i) => uv.getX(i)))).toEqual(new Set([0.5]))
  const visibleColors = new Set(Array.from({ length: uv.count }, (_, i) => rows[Math.floor(uv.getY(i) * 4)]))
  expect(visibleColors).toEqual(new Set(['#a74835', '#287b70']))
})

it('checks the existing canvas limit, finish range and swatch index before mapping', () => {
  expect(() => palette([])).toThrow('at least one color')
  expect(() => palette(Array(1025).fill('#cc4455'))).toThrow('1024')
  expect(() => palette(['#cc4455'], { metalness: NaN })).toThrow('metalness')
  expect(() => palette(['#cc4455'], { roughness: 2 })).toThrow('roughness')
  expect(() => palette([NaN])).toThrow('palette hex color')
  const single = palette(['#cc4455'])
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 0], 3))
  expect(() => single.swatch(geometry, 1)).toThrow('index')
  expect(() => single.swatch(geometry, 0.5)).toThrow('integer')
  expect(() => single.swatch(new THREE.BufferGeometry(), 0)).toThrow('positions')
  expect(single.swatch(geometry, 0).getAttribute('uv').getY(0)).toBe(0.5)
  expect(geometry.getAttribute('uv')).toBeUndefined()
})
