import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { Snapshot } from './state'

// A game's fixed camera or frozen avatar, written in the frames before the editor
// freezes the scene, must not hold while editing, and must be back on Play.

let crdt: Snapshot = {}
const calls: string[] = []

vi.mock('./cmd', () => ({
  cmd: {
    crdtSnapshot: () => Promise.resolve(crdt),
    deleteComponent: (entity: string, name: string) => {
      calls.push(`delete ${entity} ${name}`)
      return Promise.resolve('')
    },
    setComponent: (entity: string, name: string, json: string) => {
      calls.push(`set ${entity} ${name} ${json}`)
      return Promise.resolve('')
    }
  }
}))

import { gameViewIn, releaseGameView, resetGameView, restoreGameView } from './inspector/game-view'

const CAMERA = { virtualCameraEntity: 520 }
const FROZEN = { mode: { $case: 'standard', standard: { disableAll: true } } }

describe('the game view while editing', () => {
  beforeEach(async () => {
    calls.length = 0
    crdt = {}
    resetGameView()
  })

  it('finds the game camera and the frozen avatar, and nothing else', () => {
    expect(gameViewIn({ '2': { MainCamera: CAMERA, Transform: {} }, '1': { InputModifier: FROZEN }, '512': { MainCamera: CAMERA } }))
      .toEqual([
        { entity: '2', name: 'MainCamera', json: JSON.stringify(CAMERA) },
        { entity: '1', name: 'InputModifier', json: JSON.stringify(FROZEN) }
      ])
    expect(gameViewIn({ '2': { Transform: {} } })).toEqual([])
  })

  it('takes them off on pause and puts back exactly them on Play', async () => {
    crdt = { '2': { MainCamera: CAMERA }, '1': { InputModifier: FROZEN } }
    await releaseGameView()
    expect(calls).toEqual(['delete 2 MainCamera', 'delete 1 InputModifier'])

    calls.length = 0
    await restoreGameView()
    expect(calls).toEqual([`set 2 MainCamera ${JSON.stringify(CAMERA)}`, `set 1 InputModifier ${JSON.stringify(FROZEN)}`])

    calls.length = 0
    await restoreGameView()
    expect(calls).toEqual([])
  })

  it('does nothing to a game that never set a camera', async () => {
    crdt = { '2': { MainCamera: { virtualCameraEntity: null } } }
    await releaseGameView()
    await restoreGameView()
    expect(calls).toEqual([])
  })

  // A Step, or a Play into a scene that was already running, ticks our delete
  // into the scene's own CRDT: a later pause reads no camera, and must keep it.
  it('keeps the held camera when a tick has cleared the scene copy', async () => {
    crdt = { '2': { MainCamera: CAMERA } }
    await releaseGameView()
    crdt = {}
    await releaseGameView()
    crdt = { '2': { MainCamera: { virtualCameraEntity: null } } }
    await releaseGameView()
    calls.length = 0
    await restoreGameView()
    expect(calls).toEqual([`set 2 MainCamera ${JSON.stringify(CAMERA)}`])
  })

  it('takes the newer camera a stepped game wrote, and releases it too', async () => {
    crdt = { '2': { MainCamera: CAMERA } }
    await releaseGameView()
    const other = { virtualCameraEntity: 530 }
    crdt = { '2': { MainCamera: other } }
    calls.length = 0
    await releaseGameView()
    expect(calls).toEqual(['delete 2 MainCamera'])
    calls.length = 0
    await restoreGameView()
    expect(calls).toEqual([`set 2 MainCamera ${JSON.stringify(other)}`])
  })

  // Stop reloads the scene: the camera the old instance had must not come back
  // into a game that no longer sets one.
  it('forgets what an earlier instance held once the scene reloads', async () => {
    crdt = { '2': { MainCamera: CAMERA } }
    await releaseGameView()
    resetGameView()
    crdt = {}
    await releaseGameView()
    calls.length = 0
    await restoreGameView()
    expect(calls).toEqual([])
  })
})
