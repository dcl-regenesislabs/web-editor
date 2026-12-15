import { describe, expect, it } from 'vitest'
import { MAX_MODEL_COPIES, modelCopies } from './model-placement'

describe("a model's also targets", () => {
  it('takes names, ids and {into} with or without its own collisions', () => {
    expect(modelCopies(['Grill 2', '512', { into: 'Grill 3' }, { into: 'Grill 4', collisions: 'none' }]))
      .toEqual([{ into: 'Grill 2' }, { into: '512' }, { into: 'Grill 3' }, { into: 'Grill 4', collisions: 'none' }])
    expect(modelCopies(undefined)).toEqual([])
  })

  it('refuses the whole list for an entry that is not a target', () => {
    for (const entry of ['', { into: ' ' }, { into: 'Grill 2', collisions: 'solid' }, { collisions: 'none' }, 7]) expect(modelCopies([entry])).toBeNull()
    expect(modelCopies(Array.from({ length: MAX_MODEL_COPIES + 1 }, (_, i) => `Copy ${i}`))).toBeNull()
  })
})
