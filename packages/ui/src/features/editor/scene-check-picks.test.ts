import { describe, expect, it } from 'vitest'
import type { PrefabSnapshot } from '../../prefabs/format'
import { PICKS_CHECK_ID } from './scene-check-picks'
import { check, context, entityScripts, scriptRow, transform } from './scene-check-fixtures'

const NAME = 'core-schema::Name'
const PICKUP = 'custom/pickup_item/scripts/pickup-item.ts'
const QUARTER = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }
const at = (x: number, y: number, z: number) => ({ x, y, z })

function item(name: string, kind: string, position: { x: number; y: number; z: number }, supply = 'endless', parent = 0, range?: number): PrefabSnapshot[string] {
  const reach: Record<string, { type: string; value: unknown }> = range === undefined ? {} : { range: { type: 'number', value: range } }
  return {
    [NAME]: { value: name },
    Transform: transform(position, parent),
    ...entityScripts([scriptRow(PICKUP, { kind: { type: 'string', value: kind }, supply: { type: 'string', value: supply }, ...reach })])
  }
}

describe('two things to pick up side by side', () => {
  const run = check(PICKS_CHECK_ID)

  it('warns of crates of different kinds 1.5 m apart, where picks went wrong', () => {
    const snapshot = { '512': item('Tomato Crate', 'Tomato', at(4, 0, 6)), '513': item('Onion Crate', 'Onion', at(5.5, 0, 6)) }
    const found = run(context({ snapshot }))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ id: PICKS_CHECK_ID, level: 'warning', title: '"Tomato Crate" and "Onion Crate" are 1.50 m apart', entityId: '512' })
    expect(found[0].detail).toContain('a player reaching for one is often handed the other. Move them at least 1.6 m apart.')
  })

  it('leaves 1.7 m apart alone, where 30 played picks all went right', () => {
    const snapshot = { '512': item('Tomato Crate', 'Tomato', at(4, 0, 6)), '513': item('Lettuce Crate', 'Lettuce', at(5.7, 0, 6)) }
    expect(run(context({ snapshot }))).toEqual([])
  })

  it('warns only where one spot is in reach of both, whatever the reach of each', () => {
    const crates = (tomato: number, onion?: number) => run(context({ snapshot: {
      '512': item('Tomato Crate', 'Tomato', at(4, 0, 6), 'endless', 0, tomato),
      '513': item('Onion Crate', 'Onion', at(5.5, 0, 6), 'endless', 0, onion)
    } }))
    expect(crates(0.5, 0.5)).toEqual([])
    expect(crates(0.5).map((f) => f.title)).toEqual(['"Tomato Crate" and "Onion Crate" are 1.50 m apart'])
  })

  it('leaves alone the same kind, a look, and an item on another floor', () => {
    const snapshot = {
      '512': item('Tomato Crate', 'Tomato', at(4, 0, 6)),
      '513': item('Tomato Basket', 'tomato ', at(4.5, 0, 6)),
      '514': item('Onion Look', 'Onion', at(4, 0, 6.5), 'look only'),
      '515': item('Roof Onion', 'Onion', at(4, 3, 6.5))
    }
    expect(run(context({ snapshot }))).toEqual([])
  })

  it('measures an item under a turned group inside a stretched one where the player finds it', () => {
    // 8,0,8 + stretch (2,1,1) of (the quarter turn of 1,0,0 = 0,0,-1) puts the onion at 8,0,7: 1.5 m from the tomato
    const snapshot: PrefabSnapshot = {
      '600': { Transform: { ...transform(at(8, 0, 8)), scale: at(2, 1, 1) } },
      '601': { Transform: { ...transform(at(0, 0, 0), 600), rotation: QUARTER } },
      '512': item('Onion Crate', 'Onion', at(1, 0, 0), 'endless', 601),
      '513': item('Tomato Crate', 'Tomato', at(8, 0, 8.5))
    }
    expect(run(context({ snapshot })).map((f) => f.title)).toEqual(['"Onion Crate" and "Tomato Crate" are 1.50 m apart'])
  })
})
