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

it.each([
  ['addons.atmosphere(root, {})', ''],
  ['addons.strew(root, variants, district)', ''],
  ['addons.strew (root, variants, district)', '-optimized-' + 'f'.repeat(64)]
])('does not measure a piece that spans the land: %s', (script, suffix) => {
  const files = sample()
  const rows = JSON.parse(new TextDecoder().decode(files.get('assets/scene/main.composite')))
  const src = 'models/around-1a2b3c4d' + suffix + '.glb'
  rows.components[0].data[513].json.src = src
  files.set('assets/scene/main.composite', bytes(rows))
  files.set(src, model)
  const hints = () => {
    const result = sceneInspection(files)
    if (!('hints' in result)) throw Error('Expected inspection')
    return result.hints.filter((h) => h.includes('overlap'))
  }
  expect(hints()).toHaveLength(1)
  files.set('models/src/around.js', new TextEncoder().encode(script))
  expect(hints()).toHaveLength(0)
})
