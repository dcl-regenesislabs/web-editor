import { describe, expect, it } from 'vitest'
import type { PrefabSnapshot } from '../../prefabs/format'
import { RESOURCE_EXAMPLE_ID } from './scene-check-resource'
import { check, context, entityScripts, scriptRow, transform } from './scene-check-fixtures'

const NAME = 'core-schema::Name'
const NODE = 'custom/resource_node/scripts/resource-node.ts'
const PICKUP = 'custom/pickup_item/scripts/pickup-item.ts'
const ROCK = 'custom/resource_node/models/rock.glb'
const run = check(RESOURCE_EXAMPLE_ID)

type Components = PrefabSnapshot[string]

function node(name: string, kind: string, src = ROCK, heldModel = 'models/ore.glb'): Components {
  return {
    [NAME]: { value: name },
    Transform: transform(),
    GltfContainer: { src },
    ...entityScripts([scriptRow(NODE, { kind: { type: 'string', value: kind }, heldModel: { type: 'string', value: heldModel } })])
  }
}

describe('a Resource Node left as the gold-ore example', () => {
  it('warns of a node that gives Wood but is still the gold rock with a gold lump', () => {
    const found = run(context({ snapshot: { '512': node('Oak Tree', 'Wood') } }))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ id: RESOURCE_EXAMPLE_ID, level: 'warning', title: 'Resource Node "Oak Tree" still looks like the gold-ore example', entityId: '512' })
    expect(found[0].detail).toContain('gives "Wood" but keeps the gold-ore rock as its model and a gold lump as what lands in the hand')
    expect(found[0].detail).toContain('custom/resource_node/ai.md')
  })

  it('passes the example itself and any gold or ore, in the scene\'s language too', () => {
    for (const kind of ['Gold Ore', 'Iron Ore', 'Oro', 'Gold', 'Pepita de oro']) {
      expect(run(context({ snapshot: { '512': node('Mine', kind) } }))).toEqual([])
    }
  })

  it('names only what is left: a new model with the gold lump still in hand', () => {
    const found = run(context({ snapshot: { '512': node('Oak Tree', 'Wood', 'assets/models/oak.glb') } }))
    expect(found[0].detail).toContain('keeps a gold lump as what lands in the hand')
    expect(found[0].detail).not.toContain('rock as its model')
  })

  it('passes a node whose look comes from a Pickup Item of its kind', () => {
    const snapshot = {
      '512': node('Oak Tree', 'Wood', 'assets/models/oak.glb'),
      '513': { [NAME]: { value: 'Wood Look' }, Transform: transform(), GltfContainer: { src: 'assets/models/log.glb' },
        ...entityScripts([scriptRow(PICKUP, { kind: { type: 'string', value: 'wood' }, supply: { type: 'string', value: 'look only' } })]) }
    }
    expect(run(context({ snapshot }))).toEqual([])
  })

  it('waits while the assistant is still building the node\'s model', () => {
    const snapshot = { '512': node('Oak Tree', 'Wood', ROCK, 'assets/models/log.glb') }
    expect(run(context({ snapshot, modelBuilds: { started: true, building: ['Oak Tree'] } }))).toEqual([])
    expect(run(context({ snapshot }))).toHaveLength(1)
  })
})
