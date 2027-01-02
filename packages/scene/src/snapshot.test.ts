import { expect, it, vi } from 'vitest'
import { cmd } from './cmd'
import { applyExternalComponentDelete, applyExternalComponentWrite, resyncSnapshot } from './inspector'
import { resetSaveChangelog, state } from './state'

it('keeps placements and deletions made while the frozen editor is fetching its snapshot', async () => {
  const stale = { '514': { Visibility: {} }, '515': { Transform: { parent: 0 } } }
  const read = vi.spyOn(cmd, 'crdtSnapshot').mockResolvedValueOnce(stale)
  state.frozen = true
  const transform = { position: { x: 3, y: 1, z: 2 }, parent: 0 }
  try {
    const pending = resyncSnapshot()
    applyExternalComponentWrite('514', 'Transform', JSON.stringify(transform))
    applyExternalComponentDelete('514', 'Visibility')
    await pending
    expect(state.snapshot['514']).toEqual({ Transform: transform })
    expect(state.snapshot['515']).toEqual(stale['515'])
  } finally {
    read.mockRestore()
    resetSaveChangelog()
  }
})
