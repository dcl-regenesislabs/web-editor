import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { state } from '@scene/state'
import type { LiveSceneInfo } from '@scene/bevy-api/interface'
import { reattachScene } from './boot'

// "Reload editor" looked for the scene with a page-side resolve that never found one: 90 s later the editor had
// no scene, and with it no Play.

const engine = vi.hoisted(() => ({ live: [] as unknown[], calls: [] as string[] }))
// the page's own build swaps this module in (packages/ui/vite.config.ts)
vi.mock('@scene/current-scene', async () => await vi.importActual('../engine/current-scene-web'))
vi.mock('../engine/bus', () => ({
  onSceneMessage: () => () => {},
  sendToScene: async (msg: { type: string }) => { engine.calls.push(msg.type) },
  sceneRpc: async (method: string) => (method === 'liveSceneInfo' ? engine.live : undefined),
  startBusPolling: () => {},
  stopBus: () => {}
}))
vi.mock('@scene/cmd', async (real) => {
  const actual = await real<typeof import('@scene/cmd')>()
  return { cmd: {
    ...actual.cmd,
    setScene: async (hash: string) => { engine.calls.push(`set_scene ${hash}`) },
    freezeScene: async () => { engine.calls.push('freeze_scene') },
    sceneStats: async () => '',
    time: async () => '',
    crdtSnapshot: async () => ({ '512': { Transform: {} } })
  } }
})

const scene = (hash: string, more: Partial<LiveSceneInfo> = {}): LiveSceneInfo => ({
  hash, title: hash, parcels: [{ x: 0, y: 0 }], isPortable: false, isBroken: false, isBlocked: false, isSuper: false, sdkVersion: '7', ...more
})

beforeEach(() => {
  engine.calls = []
  engine.live = [scene('b64-editor', { isSuper: true }), scene('bafy-world'), scene('b64-mine', { title: 'Renamed' })]
  state.scene = scene('b64-mine')
  state.status = 'ready'
  state.snapshot = {}
})
afterEach(() => {
  state.scene = undefined
  state.status = 'logging-in'
})

it.each([['the scene being edited', 'b64-mine'], ['the open preview, once the editor has lost its scene', undefined]])('attaches again to %s, at the first try', async (_, hash) => {
  if (hash === undefined) state.scene = undefined
  await reattachScene()
  expect(state.status).toBe('ready')
  expect(state.scene?.title).toBe('Renamed')
  expect(state.frozen).toBe(true)
  expect(state.snapshot['512']).toBeDefined()
  expect(engine.calls).toContain('set_scene b64-mine')
  expect(engine.calls).toContain('resync')
})
