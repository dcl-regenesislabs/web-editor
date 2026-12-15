import { buildAuthoredFromSelection, computeSaveDiff } from './save-diff'
import { describe, it, expect, beforeEach } from 'vitest'
import {
  state,
  captureSaveChangelog,
  markEdited,
  markEntityDeleted,
  markComponentDeleted,
  isRuntimeEntity,
  provenanceBaseline,
  resetSaveChangelog,
  type Snapshot
} from './state'

// An entity the scene's CODE spawned exists only while the scene runs — the code
// recreates it on the next run. Authoring one into main.composite would make the
// next run show two: the saved copy and the one the code spawns. So dragging its
// gizmo has to stay a runtime-only change.
//
// The test is "absent from the save baseline AND not created by the editor",
// because both editor-created and code-spawned entities are missing from the
// baseline — only the editor knows which ones are its own.
const baseline = { '512': { Transform: {} } } as unknown as Snapshot

beforeEach(() => {
  resetSaveChangelog()
  state.initialBaseline = null
  state.savedBaseline = null
})

describe('isRuntimeEntity', () => {
  it('is false for an entity the composite authored', () => {
    expect(isRuntimeEntity('512', baseline)).toBe(false)
  })

  it('is true for one the scene’s code spawned', () => {
    expect(isRuntimeEntity('777', baseline)).toBe(true)
  })

  it('is false for one the editor created this session', () => {
    state.createdEntities.add('900')
    expect(isRuntimeEntity('900', baseline)).toBe(false)
  })

  // with no baseline we cannot tell code-spawned from authored, and wrongly
  // claiming "runtime" would silently drop real edits from the save
  it('claims nothing when there is no baseline to compare against', () => {
    expect(isRuntimeEntity('777', null)).toBe(false)
  })

  it('forgets editor-created ids once the changelog is reset', () => {
    state.createdEntities.add('900')
    resetSaveChangelog()
    // after a save the entity is in the new baseline, so it is authored from then
    // on — keeping it in createdEntities would only mask a later code-spawned id
    expect(isRuntimeEntity('900', baseline)).toBe(true)
    expect(isRuntimeEntity('900', { ...baseline, '900': {} } as unknown as Snapshot)).toBe(false)
  })
})

describe('provenanceBaseline', () => {
  it('uses /crdt_initial before any save', () => {
    state.initialBaseline = baseline
    expect(provenanceBaseline()).toBe(baseline)
  })

  // Regression: an imported/created entity must stay "authored" after the save
  // that cleared it from createdEntities — the saved set has it, /crdt_initial
  // never will.
  it('prefers the saved authored set once a save happened', () => {
    state.initialBaseline = baseline
    state.createdEntities.add('900')
    expect(isRuntimeEntity('900', provenanceBaseline())).toBe(false)

    state.savedBaseline = { ...baseline, '900': {} } as unknown as Snapshot
    resetSaveChangelog()
    expect(isRuntimeEntity('900', provenanceBaseline())).toBe(false)
  })
})

it('keeps edits, deletions and newly placed entities made while a composite is being written', () => {
  state.createdEntities = new Set(['516'])
  markEdited('516', 'Name', 'Trigger Zone')
  markEdited('516', 'Transform', {})
  markComponentDeleted('512', 'MeshRenderer')
  const saved = captureSaveChangelog()

  markEdited('516', 'Name', 'Checkpoint')
  markEdited('512', 'MeshRenderer', {})
  markComponentDeleted('516', 'Transform')
  markEntityDeleted('513')
  state.createdEntities = new Set([...state.createdEntities, '517'])
  markEdited('517', 'Name', 'Meta')
  saved()

  expect(state.createdEntities).toEqual(new Set(['517']))
  expect(isRuntimeEntity('517', baseline)).toBe(false)
  expect(state.editorValues.get('516/Name')).toBe('Checkpoint')
  expect(state.editorValues.get('517/Name')).toBe('Meta')
  expect(state.editedComponents.has('512/MeshRenderer')).toBe(true)
  expect(state.deletedComponents).toEqual(new Set(['516/Transform']))
  expect(state.deletedEntities).toEqual(new Set(['513']))
  captureSaveChangelog()()
  expect(state.createdEntities.size + state.editorValues.size + state.editedComponents.size +
    state.deletedEntities.size + state.deletedComponents.size).toBe(0)
})

it('keeps a repeated deletion across two saves even when the live snapshot lags', () => {
  const initial = { '512': { Transform: {}, MeshRenderer: {} } } as unknown as Snapshot
  const names = state.componentNames
  state.componentNames = ['Transform', 'MeshRenderer']
  try {
    markComponentDeleted('512', 'MeshRenderer')
    const rows = computeSaveDiff(initial, initial)
    const acknowledge = captureSaveChangelog()
    markEdited('512', 'MeshRenderer', {})
    markComponentDeleted('512', 'MeshRenderer')
    const saved = buildAuthoredFromSelection(initial, rows, new Map()) as Snapshot
    acknowledge()
    expect(saved).toEqual({ '512': { Transform: {} } })
    expect(buildAuthoredFromSelection(saved, computeSaveDiff(saved, initial), new Map())).toEqual(saved)
  } finally {
    state.componentNames = names
  }
})
