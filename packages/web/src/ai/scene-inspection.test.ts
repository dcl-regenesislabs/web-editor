import { it, expect } from 'vitest'
import { planDistrict } from '@dcl-editor/contract'
import { sceneInspection } from './scene-inspection'

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value))
const model = bytes({
  asset: { version: '2.0' },
  scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  accessors: [{ count: 3, min: [-0.2, 0, -0.2], max: [0.2, 1, 0.2] }],
  animations: [{ name: 'Turn' }]
})

function sample() {
  const { spec, route } = planDistrict({ setting: 'landscape', rise: 2, seed: 35 })
  const { x, z, height: y } = route[3]
  const src = 'models/part.glb'
  const position = { x, y, z }
  const rows = [
    {
      name: 'core::GltfContainer',
      data: { 513: { json: { src } }, 514: { json: { src } }, 515: { json: { src: 'models/absent.glb' } } }
    },
    { name: 'core::Animator', data: { 514: { json: { states: [{ clip: 'Missing' }] } } } },
    {
      name: 'core::Transform',
      data: {
        512: { json: { position, scale: { x: 1, y: 2, z: 1 } } },
        513: { json: { parent: 512, position: { x: 0, y: 0.7, z: 0 } } },
        514: { json: { position: { x, y: y + 1.4, z } } }
      }
    }
  ]
  return new Map([
    ['models/src/terrain.js', new TextEncoder().encode('const district = ' + JSON.stringify(spec) + '\nother()')],
    [src, model],
    ['assets/scene/main.composite', bytes({ components: rows })]
  ])
}

it('checks scaled child bounds against known grade, clip wiring and missing files', () => {
  const result = sceneInspection(sample())
  expect(result.checked).toBe(2)
  if (!('hints' in result)) throw Error('Expected placement check')
  expect(result.animated).toBe(2)
  expect(result.hints).toEqual(
    expect.arrayContaining([
      '#513 base 1.40 m relative to Landmark',
      '#514 and #513 overlap deeply',
      '#515 missing model',
      '#514 references an unknown clip',
      expect.stringContaining('without a saved Animator')
    ])
  )
})
it('does not infer ground level from a custom terrain script', () => {
  const files = sample()
  files.set('models/src/terrain.js', bytes('custom'))
  const result = sceneInspection(files)
  if (!('hints' in result)) throw Error('Expected placement check')
  expect(result.hints.some((h) => h.includes('relative'))).toBe(false)
  expect(sceneInspection(new Map())).toEqual({ checked: false })
})

it('warns about small props behind the player, including rotated arrival views', () => {
  const files = sample()
  const { x, z, height } = planDistrict({ setting: 'landscape', rise: 2, seed: 35 }).route[3]
  const spawn = (offset: number) => {
    files.set(
      'scene.json',
      bytes({
        spawnPoints: [
          {
            default: true,
            position: { x: x - 2, y: height + 1.4, z: z + offset },
            cameraTarget: { x, y: 1, z: z + offset }
          }
        ]
      })
    )
    const report = sceneInspection(files)
    if (!('hints' in report)) throw Error('Expected a report')
    return report.hints.find((h) => h.includes('behind the player'))
  }
  expect(spawn(0)).toContain('#514')
  expect(spawn(2)).toBeUndefined()
})

it('suggests a lateral adjustment for a small prop with its centre obscured on a diagonal approach', () => {
  const files = sample()
  files.set('scene.json', bytes({ spawnPoints: [{ position: { x: 20, y: 0, z: 12 }, cameraTarget: { x: 40, y: 1, z: 30 } }] }))
  const check = (x: number, width: number) => {
    files.set('assets/scene/main.composite', bytes({ components: [
      { name: 'core::GltfContainer', data: { 513: { json: { src: 'models/part.glb' } } } },
      { name: 'core::Transform', data: { 513: { json: { position: { x, y: 0, z: 16 }, scale: { x: width, y: 1, z: width } } } } }
    ] }))
    const report = sceneInspection(files)
    return 'hints' in report && report.hints.some(hint => hint.includes('sideways shift'))
  }
  expect(check(24, 2)).toBe(true)
  expect(check(22, 2)).toBe(false)
  expect(check(24, 8)).toBe(false)
})

it('warns when a transformed model spans the player start even without a camera target', () => {
  const files = sample()
  const { x, z, height } = planDistrict({ setting: 'landscape', rise: 2, seed: 35 }).route[3]
  const warnings = (y: number) => {
    files.set('scene.json', bytes({ spawnPoints: [{ position: { x, z, y } }] }))
    const result = sceneInspection(files)
    if (!('hints' in result)) throw Error('Expected inspection')
    return result.hints.filter(h => h.includes('surround player spawn'))
  }
  expect(warnings(height + 1.4)).toHaveLength(2)
  expect(warnings(height + 4)).toHaveLength(0)
})

it('checks the saved approach against rotated solid boxes without treating pointer controls as walls', () => {
  const files = sample()
  files.set('scene.json', bytes({ spawnPoints: [{ position: { x: 10, y: 0, z: 5 } }] }))
  const check = (x: number, y: number, mask: number, angle: number) => {
    const transform = { position: { x, y, z: 9 }, scale: { x: 3, y: 1, z: 0.2 },
      rotation: { x: 0, y: Math.sin(angle / 2), z: 0, w: Math.cos(angle / 2) } }
    files.set('assets/scene/main.composite', bytes({ components: [
      { name: 'core::Transform', data: { 513: { json: transform } } },
      { name: 'core::MeshCollider', data: { 513: { json: { mesh: { box: {} }, collisionMask: mask } } } }
    ] }))
    const result = sceneInspection(files, { spawn: [20, 0, 5], stand: [10, 0, 12] })
    if (!('hints' in result)) throw Error('No report')
    expect(result.hints[0]).toContain('Saved spawn differs')
    return result.hints.some(t => t.includes('physics box'))
  }
  expect(check(11, 0.5, 2, 0)).toBe(true)
  expect(check(11, 0.5, 2, Math.PI / 2)).toBe(false)
  expect(check(10, 0.5, 1, 0)).toBe(false)
  expect(check(10, -0.5, 2, 0)).toBe(false)
  expect(check(10, 3, 2, 0)).toBe(false)
})

it('checks the distant cue from the controls against scaled, rotated scenery between them', () => {
  const files = new Map([['models/pier.glb', model]])
  const view = (x: number, z: number, y = 0) => {
    const rotation = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }
    files.set('assets/scene/main.composite', bytes({ components: [
      { name: 'core::GltfContainer', data: { 514: { json: { src: 'models/pier.glb' } } } },
      { name: 'core::Transform', data: {
        514: { json: { position: { x, y, z }, scale: { x: 1, y: 3, z: 8 }, rotation } }
      } }
    ] }))
    const result = sceneInspection(files, { spawn: [6, 0, 0], stand: [0, 0, 0], watch: [0, 1.6, 20] })
    if (!('hints' in result)) throw Error('Expected inspection')
    return result.hints.some(h => h.includes('#514 bounds may hide'))
  }
  expect(view(1, 10)).toBe(true)
  expect(view(2, 10)).toBe(false)
  expect(view(1, 10, 2)).toBe(false)
  expect(view(0, 0)).toBe(false)
  expect(view(0, 20)).toBe(false)
  expect(view(0, 25)).toBe(false)
})
