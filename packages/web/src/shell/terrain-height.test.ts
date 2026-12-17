import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { encodeGlb } from '@ui/three/encode-glb'
import { sceneInspection } from '../ai/scene-inspection'
import { applyAssistantSettings, sceneJsonBytes } from './scene-json'

function project(componentType: number) {
  const positions = new Float32Array([0, 0, 0, -4, 2, 0, 0, 0, 4])
  const indices = componentType === 5125 ? new Uint32Array([0, 1, 2]) : new Uint16Array([0, 1, 2])
  const bin = new Uint8Array(positions.byteLength + indices.byteLength)
  bin.set(new Uint8Array(positions.buffer))
  bin.set(new Uint8Array(indices.buffer), positions.byteLength)
  const glb = encodeGlb({
    asset: { version: '2.0' },
    nodes: [{ name: 'Terrain path', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [{ bufferView: 0, count: 3, type: 'VEC3', componentType: 5126 }, { bufferView: 1, count: 3, type: 'SCALAR', componentType }],
    buffers: [{ byteLength: bin.byteLength }],
    bufferViews: [{ buffer: 0, byteLength: positions.byteLength }, { buffer: 0, byteLength: indices.byteLength, byteOffset: positions.byteLength }]
  }, bin)
  const src = 'models/terrain-1234abcd.glb'
  const components = [
    { name: 'core::GltfContainer', data: { 512: { json: { src } } } },
    { name: 'core::Transform', data: { 512: { json: { parent: 0 } } } }
  ]
  return new Map<string, Uint8Array>([
    [src, glb], ['assets/scene/main.composite', sceneJsonBytes({ components })],
    ['models/src/terrain.js', new TextEncoder().encode('const ground=addons.terrain(JSON.parse("{}"))')]
  ])
}

const below = { x: 2, y: 0.5, z: 1 }
const above = { ...below, y: 4 }
const outside = { ...below, z: 12 }

it('warns when a large room starts on the flat meadow but extends into its rim', () => {
  const files = new Map<string, Uint8Array>()
  const terrain = 'models/terrain-f2bddd39.glb'
  for (const file of [terrain, 'models/src/terrain.js'])
    files.set(file, readFileSync(new URL('../../../kit/templates/blank/' + file, import.meta.url)))
  files.set('models/room.glb', sceneJsonBytes({
    asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ count: 3, min: [-8, 0, -16], max: [8, 4, 16] }]
  }))
  function check(z: number, scale: number) {
    files.set('assets/scene/main.composite', sceneJsonBytes({ components: [
      { name: 'core::GltfContainer', data: { 512: { json: { src: terrain } }, 513: { json: { src: 'models/room.glb' } } } },
      { name: 'core::Transform', data: { 512: { json: {} }, 513: { json: {
        position: { x: 32, y: 0, z }, scale: { x: scale, y: 1, z: scale }
      } } } }
    ] }))
    return sceneInspection(files)
  }
  expect(check(43, 1)).toMatchObject({ hints: [expect.stringContaining('#513 terrain is')] })
  expect(check(32, 0.5)).toMatchObject({ hints: [] })
  files.set('models/src/terrain.js', new TextEncoder().encode('custom'))
  expect(check(43, 1)).toMatchObject({ hints: [] })
})

const input = { spawnPoints: [{ position: below, cameraTarget: above }, { position: above }, { position: outside }] }

it.each([5123, 5125])('checks an existing low spawn and raises new assistant spawns on the exported slope (%i)', type => {
  const files = project(type)
  files.set('scene.json', sceneJsonBytes(input))
  expect(sceneInspection(files)).toMatchObject({ hints: [expect.stringContaining('below terrain at 1.00 m')] })
  const next = applyAssistantSettings({}, input, files)
  expect(next.spawnPoints?.map(p => p.position)).toEqual([{ ...below, y: 1.1 }, above, outside])
  expect(next.spawnPoints?.[0].cameraTarget).toEqual(above)
  expect(below.y).toBe(0.5)
  files.set('scene.json', sceneJsonBytes(next))
  expect(sceneInspection(files)).toMatchObject({ hints: [] })
})

it('preserves manual spawn settings, unrelated edits, custom terrain and unreadable surfaces', () => {
  const files = project(5123)
  expect(applyAssistantSettings(input, { permissions: [] }, files).spawnPoints).toEqual(input.spawnPoints)
  files.set('models/terrain-1234abcd.glb', new Uint8Array(10))
  expect(applyAssistantSettings({}, input, files).spawnPoints?.[0].position).toEqual(below)
  files.set('models/src/terrain.js', new TextEncoder().encode('custom'))
  expect(applyAssistantSettings({}, input, files).spawnPoints?.[0].position).toEqual(below)
})
