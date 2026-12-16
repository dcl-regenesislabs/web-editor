import { afterEach, describe, it, expect, vi } from 'vitest'
import { cmd } from '../cmd'
import { state } from '../state'
import { resetAnimationHold, stripAnimationHolds, syncAnimationHold } from './animation-hold'

// The editor stops a paused scene's animations by writing an Animator whose only
// state names a clip that cannot exist: the engine drops states it can't resolve,
// so nothing is left playing. That write echoes back through /crdt_snapshot, and
// the logical view must never show it.
const snapshot = (comps: Record<string, Record<string, unknown>>): Record<string, Record<string, unknown>> => comps

describe('stripAnimationHolds', () => {
  it('removes the editor’s hold', () => {
    const s = snapshot({ '512': { Animator: { states: [{ clip: '__editor_paused__', playing: false }] } } })
    stripAnimationHolds(s)
    expect(s['512'].Animator).toBeUndefined()
  })

  it('keeps an Animator the scene authored', () => {
    const authored = { states: [{ clip: 'Idle', playing: true }] }
    const s = snapshot({ '512': { Animator: authored } })
    stripAnimationHolds(s)
    expect(s['512'].Animator).toEqual(authored)
  })

  // "Add component" seeds every repeated field with [], so an empty state list is
  // what a just-added Animator looks like. Treating that as ours would delete the
  // user's new component out of the snapshot on the next ingest.
  it('keeps a freshly added, still-empty Animator', () => {
    const s = snapshot({ '512': { Animator: { states: [] } } })
    stripAnimationHolds(s)
    expect(s['512'].Animator).toEqual({ states: [] })
  })

  it('leaves entities without an Animator alone', () => {
    const s = snapshot({ '512': { GltfContainer: { src: 'm.glb' } } })
    stripAnimationHolds(s)
    expect(s['512']).toEqual({ GltfContainer: { src: 'm.glb' } })
  })
})

describe('Play with animated and static models together', () => {
  const animator = { states: [{ clip: 'Run', playing: true }] }
  afterEach(() => {
    state.snapshot = {}
    state.frozen = false
    resetAnimationHold()
    vi.restoreAllMocks()
  })

  it('does not mix Animator restores and deletes in the same engine flush', async () => {
    const set = vi.spyOn(cmd, 'setComponent').mockResolvedValue('')
    const drop = vi.spyOn(cmd, 'deleteComponent').mockResolvedValue('')
    state.snapshot = {
      '512': { GltfContainer: { src: 'ground.glb' } },
      '513': { GltfContainer: { src: 'runner.glb' }, Animator: animator }
    }
    state.frozen = true
    syncAnimationHold()
    set.mockClear()
    state.frozen = false
    syncAnimationHold()
    expect(set).toHaveBeenCalledWith('513', 'Animator', JSON.stringify(animator))
    expect(drop).not.toHaveBeenCalled()
    await vi.waitFor(() => {
      syncAnimationHold()
      expect(drop).toHaveBeenCalledWith('512', 'Animator')
    })
    syncAnimationHold()
    expect(set).toHaveBeenCalledTimes(1)
    expect(drop).toHaveBeenCalledTimes(1)
  })
})
