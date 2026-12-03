import { describe, expect, it } from 'vitest'
import type { PrefabSnapshot } from '../../prefabs/format'
import { CARRY_CHECK_IDS } from './scene-check-carry'
import { check, context, entityScripts, scriptRow, transform } from './scene-check-fixtures'

const NAME = 'core-schema::Name'
const PICKUP = 'custom/pickup_item/scripts/pickup-item.ts'
const STATION = 'custom/work_station/scripts/work-station.ts'
const BOX = { mesh: { $case: 'box', box: { uvs: [] } } }
const MODEL = { src: 'assets/models/thing.glb' }
const KIT_BROWN = { material: { $case: 'pbr', pbr: { albedoColor: { r: 0.55, g: 0.4, b: 0.27, a: 1 } } } }
// a quarter turn about y: +x becomes -z
const QUARTER = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }

type Components = PrefabSnapshot[string]
const at = (x: number, y: number, z: number) => ({ x, y, z })

function entity(name: string, position = at(0, 0, 0), extra: Components = {}, parent = 0): Components {
  return { [NAME]: { value: name }, Transform: transform(position, parent), ...extra }
}
function pickup(kind: string, supply = 'one item'): Components {
  return entityScripts([scriptRow(PICKUP, { kind: { type: 'string', value: kind }, supply: { type: 'string', value: supply } })])
}
const station = entityScripts([scriptRow(STATION)])

describe('a station, item or look that draws nothing', () => {
  const run = check(CARRY_CHECK_IDS.drawsNothing)

  it('warns of a look whose model was lost, since every carried copy of its kind is invisible', () => {
    const snapshot = { '512': entity('Look Plate With Meat', at(2, 0, 3), pickup('Plate With Meat', 'look only')) }
    const found = run(context({ snapshot }))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ id: CARRY_CHECK_IDS.drawsNothing, level: 'warning', title: 'Look "Look Plate With Meat" draws nothing', entityId: '512' })
    expect(found[0].detail).toContain('so every carried, placed or dropped "Plate With Meat" is invisible')
    expect(found[0].detail).toContain('Put the model on "Look Plate With Meat" itself or on a child of it.')
  })

  it('warns of an item whose model is gone though a model stands on its spot, which carried copies never take', () => {
    const snapshot = {
      '512': entity('Lettuce', at(5, 0, 5), pickup('Lettuce')),
      '513': entity('Lettuce Crate Model', at(5, 0.2, 5), { GltfContainer: MODEL })
    }
    const found = run(context({ snapshot }))
    expect(found.map((f) => f.title)).toEqual(['Pickup Item "Lettuce" draws nothing'])
    expect(found[0].detail).toContain('not "Lettuce Crate Model" beside it')
  })

  it('passes a station drawn by its own model on its spot, up to 0.6 m across', () => {
    const scene = (modelAt: { x: number; y: number; z: number }): PrefabSnapshot => ({
      '512': entity('Comal 1', at(4, 0, 4), station),
      '513': entity('Comal 1 Model', modelAt, { GltfContainer: MODEL })
    })
    expect(run(context({ snapshot: scene(at(4.5, 1.2, 4.3)) }))).toEqual([])
    expect(run(context({ snapshot: scene(at(4.5, 0, 4.4)) })).map((f) => f.title)).toEqual(['Work Station "Comal 1" draws nothing'])
  })

  it('finds the model on its spot through a turned group inside a stretched one', () => {
    // 8,0,8 + stretch (2,1,1) of (the quarter turn of 1,0,0 = 0,0,-1) puts the model at 8,0,7, on the station
    const snapshot = {
      '512': entity('Counter', at(8, 0, 7), station),
      '600': { Transform: { ...transform(at(8, 0, 8)), scale: at(2, 1, 1) } },
      '601': { Transform: { ...transform(at(0, 0, 0), 600), rotation: QUARTER } },
      '602': entity('Counter Model', at(1, 0, 0), { GltfContainer: MODEL }, 601)
    }
    expect(run(context({ snapshot }))).toEqual([])
  })

  it('waits for a model still being built into the station or one of its parts', () => {
    const snapshot = { '512': entity('Board 2', at(3, 0, 3), station), '513': entity('Board 2 Visual', at(0, 0, 0), {}, 512) }
    expect(run(context({ snapshot, modelBuilds: { started: true, building: ['board 2 visual'] } }))).toEqual([])
    expect(run(context({ snapshot, modelBuilds: { started: true, building: [] } }))).toHaveLength(1)
    expect(run(context({ snapshot }))).toHaveLength(1)
  })

  it('counts what a hidden station draws as nothing, and draws a look the kit hides', () => {
    const hiddenBelow = { visible: false, propagateToChildren: true }
    const snapshot = {
      '600': entity('Kitchen', at(0, 0, 0), { VisibilityComponent: hiddenBelow }),
      '512': entity('Stove', at(2, 0, 2), { ...station, MeshRenderer: BOX }, 600),
      '513': entity('Hidden Pan', at(6, 0, 6), { ...station, MeshRenderer: BOX, VisibilityComponent: { visible: false } }),
      '514': entity('Room', at(0, 0, 0), { VisibilityComponent: { visible: false, propagateToChildren: false } }),
      '515': entity('Sink', at(9, 0, 9), { ...station, MeshRenderer: BOX }, 514),
      '516': entity('Soup Look', at(12, 0, 2), { ...pickup('Soup', 'look only'), GltfContainer: MODEL, VisibilityComponent: { visible: false, propagateToChildren: true } })
    }
    const found = run(context({ snapshot }))
    expect(found.map((f) => f.title)).toEqual(['Work Station "Stove" draws nothing', 'Work Station "Hidden Pan" draws nothing'])
    expect(found[0].detail).toContain('everything it and its children draw is hidden')
  })
})

describe('a station or item still a box after models were built', () => {
  const run = check(CARRY_CHECK_IDS.standIn)
  const snapshot = {
    '512': entity('Board 2', at(3, 0, 3), { ...station, MeshRenderer: BOX, Material: KIT_BROWN }),
    '513': entity('Board 1', at(6, 0, 3), station),
    '514': entity('Board 1 Visual', at(0, 0, 0), { GltfContainer: MODEL, MeshRenderer: BOX }, 513)
  }

  it('warns of a station left out of the model list, in the kit stand-in colour', () => {
    const found = run(context({ snapshot, modelBuilds: { started: true, building: [] } }))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ level: 'warning', title: 'Work Station "Board 2" is still a box', entityId: '512' })
    expect(found[0].detail).toContain('only a box in the kit\'s stand-in colour')
    expect(found[0].detail).toContain('Order its model with build_models')
  })

  it('stays quiet before any model was ordered and while its own model builds', () => {
    expect(run(context({ snapshot }))).toEqual([])
    expect(run(context({ snapshot, modelBuilds: { started: false, building: [] } }))).toEqual([])
    expect(run(context({ snapshot, modelBuilds: { started: true, building: ['Board 2'] } }))).toEqual([])
  })
})

describe('a look whose children stay on view on phones', () => {
  const run = check(CARRY_CHECK_IDS.lookChildren)

  it('warns of a look drawn by its children, which phones leave on view', () => {
    const snapshot = {
      '512': entity('Plate Tomato', at(1, 0, 3), pickup('Plate Tomato', 'look only')),
      '513': entity('Plate', at(0, 0, 0), { GltfContainer: MODEL }, 512),
      '514': entity('Tomato Slice', at(0, 0.1, 0), { MeshRenderer: BOX }, 512)
    }
    const found = run(context({ snapshot }))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ level: 'warning', title: 'Look "Plate Tomato" shows on phones', entityId: '512' })
    expect(found[0].detail).toContain('its 2 drawn children ("Plate" and "Tomato Slice") stay on view')
  })

  it('is quiet for a look drawn by its own model, or whose drawn children hide themselves, and for items', () => {
    const snapshot = {
      '512': entity('Soup Look', at(1, 0, 3), { ...pickup('Soup', 'look only'), GltfContainer: MODEL }),
      '513': entity('Taco Look', at(3, 0, 3), pickup('Taco', 'look only')),
      '514': entity('Taco Shell', at(0, 0, 0), { GltfContainer: MODEL, VisibilityComponent: { visible: false } }, 513),
      '515': entity('Tomato Crate', at(5, 0, 3), pickup('Tomato', 'endless')),
      '516': entity('Crate Lid', at(0, 0.5, 0), { MeshRenderer: BOX }, 515)
    }
    expect(run(context({ snapshot }))).toEqual([])
  })
})
