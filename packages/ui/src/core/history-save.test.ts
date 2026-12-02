import { expect, it, vi } from 'vitest'
import { deleteSnapshotComponent, markComponentDeleted, markEdited, resetSaveChangelog, setSnapshotComponent, state, type Snapshot } from '@scene/state'
import { NAME_COMPONENT } from '@scene/custom-components'
import { buildAuthoredFromSelection, computeSaveDiff } from '@scene/save-diff'
import { clearHistory, creationEntries, pushHistory, redo, undo } from './history'

vi.mock('@scene/inspector', () => ({
  writeComponent: async (id: string, name: string, json: string) => {
    const value: unknown = JSON.parse(json)
    setSnapshotComponent(id, name, value)
    markEdited(id, name, value)
  },
  deleteComponent: (id: string, name: string) => {
    deleteSnapshotComponent(id, name)
    markComponentDeleted(id, name)
  }
}))

it('persists a redone prefab subtree after its undo was autosaved, without saving unrelated runtime entities', async () => {
  resetSaveChangelog()
  clearHistory()
  state.componentNames = ['Transform']
  const parent = { [NAME_COMPONENT]: { value: 'Platform' }, Transform: { parent: 0 } }
  const root = { [NAME_COMPONENT]: { value: 'Attached trigger' }, Transform: { parent: 600 } }
  const child = { [NAME_COMPONENT]: { value: 'Child marker' }, Transform: { parent: 601 } }
  let baseline: Snapshot = { '600': parent }
  state.snapshot = { ...baseline, '601': root, '602': child, '900': { [NAME_COMPONENT]: { value: 'Runtime NPC' } } }
  state.createdEntities = new Set(['601', '602'])
  for (const id of ['601', '602', '900']) {
    for (const [name, value] of Object.entries(state.snapshot[id])) markEdited(id, name, value)
  }
  pushHistory([...creationEntries('601', Object.keys(root)), ...creationEntries('602', Object.keys(child))])
  const save = () => {
    baseline = buildAuthoredFromSelection(baseline, computeSaveDiff(baseline, state.snapshot), new Map())
    state.savedBaseline = baseline
    resetSaveChangelog()
    return baseline
  }
  expect(save()).toEqual({ '600': parent, '601': root, '602': child })
  await undo()
  expect(save()).toEqual({ '600': parent })
  await redo()
  expect(save()).toEqual({ '600': parent, '601': root, '602': child })
  clearHistory()
  resetSaveChangelog()
})
