// The admin panel's Smart Items tab runs Creator Hub's script-backed smart items:
// their Actions are `call_script_method` (creator-hub#1667). The payloads below
// are wooden_door's, from creator-hub's packs/smart_items/assets/wooden_door/composite.json.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import type { AdminToolsValue } from '../../prefabs/admin-tools/scripts/components'
import { dispatchAction, SUPPORTED_ACTIONS } from '../../prefabs/admin-tools/scripts/actions'
import { initAdminMessageBus } from '../../prefabs/admin-tools/scripts/message-bus'

const scene = vi.hoisted(() => {
  const table = (values: Map<number, Record<string, unknown>>) => ({
    componentId: 1,
    has: (entity: number) => values.has(entity),
    getOrNull: (entity: number) => values.get(entity) ?? null,
    getMutable: (entity: number) => values.get(entity),
    getMutableOrNull: (entity: number) => values.get(entity) ?? null
  })
  return {
    table,
    actions: new Map<number, Array<{ name: string; type: string; jsonPayload: string }>>(),
    videos: new Map<number, Record<string, unknown>>(),
    announcements: new Map<number, Record<string, unknown>>(),
    systems: [] as Array<() => void>,
    listeners: new Map<string, (value: unknown, sender: string) => void>(),
    sent: [] as Array<{ message: string; payload: Record<string, unknown> }>
  }
})

vi.mock('@dcl/sdk/ecs', () => ({
  engine: { addSystem: (fn: () => void) => void scene.systems.push(fn), getEntitiesWith: () => [] },
  VideoPlayer: scene.table(scene.videos),
  SyncComponents: scene.table(new Map()),
  Name: scene.table(new Map())
}))
vi.mock('@dcl/sdk/message-bus', () => ({
  MessageBus: class {
    on(type: string, fn: (value: unknown, sender: string) => void): void {
      scene.listeners.set(type, fn)
    }
  }
}))
vi.mock('@dcl/sdk/players', () => ({ getPlayer: () => ({ userId: '0xadmin' }), onEnterScene: () => {} }))
vi.mock('~system/CommunicationsController', () => ({
  send: async ({ message }: { message: string }) => void scene.sent.push(JSON.parse(message))
}))
vi.mock('~system/SignedFetch', () => ({ signedFetch: async () => ({}) }))
vi.mock('~system/Runtime', () => ({ getRealm: async () => ({}) }))
vi.mock('../../prefabs/admin-tools/scripts/names', () => ({ cleanName: (name: string) => name, playerName: () => null }))
vi.mock('../../prefabs/admin-tools/scripts/components', () => ({
  Actions: { getOrNull: (entity: number) => (scene.actions.has(entity) ? { value: scene.actions.get(entity) } : null) },
  States: { getMutableOrNull: () => null },
  TextAnnouncements: scene.table(scene.announcements),
  VideoScreen: scene.table(new Map())
}))

const DOOR = 520 as Entity
const doorActions = (scriptPath: string): Array<{ name: string; type: string; jsonPayload: string }> => [
  { type: 'call_script_method', name: 'Open', jsonPayload: JSON.stringify({ scriptPath, methodName: 'open', params: {} }) },
  { type: 'call_script_method', name: 'Close', jsonPayload: JSON.stringify({ scriptPath, methodName: 'close', params: {} }) },
  { type: 'call_script_method', name: 'Say', jsonPayload: JSON.stringify({ scriptPath, methodName: 'say', params: { text: 'hi', times: 2 } }) }
]

class Door {
  calls: unknown[][] = []
  open(): void {
    this.calls.push(['open'])
  }
  close(): void {
    this.calls.push(['close'])
  }
  say(...args: unknown[]): void {
    this.calls.push(['say', ...args])
  }
}

function register(entity: Entity, path: string, instance: unknown): void {
  const globals = globalThis as unknown as Record<string, unknown>
  const registry = (globals.__DCL_SCRIPT_INSTANCES__ ??= new Map()) as Map<string, unknown>
  registry.set(`${entity}:${path}`, { instance, entity, path })
}

describe('call_script_method from the Smart Items tab', () => {
  let door: Door

  beforeEach(() => {
    door = new Door()
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterEach(() => {
    delete (globalThis as unknown as Record<string, unknown>).__DCL_SCRIPT_INSTANCES__
    scene.actions.clear()
    vi.restoreAllMocks()
  })

  it('is a supported action type', () => {
    expect(SUPPORTED_ACTIONS).toContain('call_script_method')
  })

  it('calls the method on the script instance the payload names', () => {
    const path = 'assets/asset-packs/wooden_door/Door.ts'
    scene.actions.set(DOOR, doorActions(path))
    register(DOOR, path, door)
    expect(dispatchAction(DOOR, 'Open')).toBe(true)
    expect(dispatchAction(DOOR, 'Close')).toBe(true)
    expect(door.calls).toEqual([['open'], ['close']])
  })

  it('passes the payload params positionally', () => {
    const path = 'assets/asset-packs/wooden_door/Door.ts'
    scene.actions.set(DOOR, doorActions(path))
    register(DOOR, path, door)
    dispatchAction(DOOR, 'Say')
    expect(door.calls).toEqual([['say', 'hi', 2]])
  })

  it('resolves a payload that still holds {assetPath} to the entity script with that file name', () => {
    scene.actions.set(DOOR, doorActions('{assetPath}/Door.ts'))
    register(DOOR, 'custom/wooden_door/Door.ts', door)
    register(521 as Entity, 'custom/other_door/Door.ts', new Door())
    dispatchAction(DOOR, 'Open')
    expect(door.calls).toEqual([['open']])
  })

  it("never calls Object.prototype's members as an action", () => {
    const path = 'assets/asset-packs/wooden_door/Door.ts'
    scene.actions.set(DOOR, [{ type: 'call_script_method', name: 'Odd', jsonPayload: JSON.stringify({ scriptPath: path, methodName: 'constructor' }) }])
    register(DOOR, path, door)
    dispatchAction(DOOR, 'Odd')
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('has no method "constructor"'))
  })

  it('does nothing, and says so, when no instance has that method', () => {
    scene.actions.set(DOOR, doorActions('assets/asset-packs/wooden_door/Door.ts'))
    expect(() => dispatchAction(DOOR, 'Open')).not.toThrow()
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('has no method "open"'))
  })
})

describe('the admin command bus', () => {
  const PANEL = 1 as Entity
  const SCREEN = 2 as Entity
  const OTHER_SCREEN = 3 as Entity

  it("shares only what admins set, under the sender's name, and only on the screens the panel manages", () => {
    scene.videos.set(SCREEN, { src: 'https://a', playing: true, volume: 1, loop: false })
    scene.videos.set(OTHER_SCREEN, { src: 'https://b', playing: true, volume: 1, loop: false })
    scene.announcements.set(PANEL, { text: '', author: '', id: '' })
    initAdminMessageBus({
      self: PANEL,
      admins: [
        { address: '0xadmin', name: 'Ada', verified: true, canBeRemoved: false },
        { address: '0xbob', name: 'Bob', verified: true, canBeRemoved: true }
      ],
      videoEntities: [SCREEN, OTHER_SCREEN],
      config: () => ({
        videoControl: { isEnabled: true, disableVideoPlayersSound: false, linkAllVideoPlayers: false, videoPlayers: [{ entity: SCREEN, customName: 'Main' }] },
        textAnnouncementControl: { isEnabled: true }
      }) as unknown as AdminToolsValue,
      onRefetchAdmins: () => {}
    })
    const receive = (type: string, payload: unknown, sender: string) => scene.listeners.get(type)!(payload, sender)

    receive('admin:set-announcement', { text: 'Hi', author: 'Ada', id: '1' }, '0xbob')
    receive('admin:set-video', { entity: OTHER_SCREEN, src: 'https://evil' }, '0xbob')
    expect(scene.announcements.get(PANEL)).toEqual({ text: 'Hi', author: 'Bob', id: '1' })
    expect(scene.videos.get(OTHER_SCREEN)?.src).toBe('https://b')

    // a value that reached the component without a command is neither shared nor kept
    Object.assign(scene.announcements.get(PANEL)!, { text: 'Forged' })
    scene.sent.length = 0
    for (let i = 0; i < 5; i++) receive('admin:request-state', {}, '0xvisitor')
    for (const system of scene.systems) system()
    const states = scene.sent.filter((message) => message.message === 'admin:sync-state')
    expect(states).toHaveLength(1)
    expect(states[0].payload.announcement).toEqual({ text: 'Hi', author: 'Bob', id: '1' })
    expect(scene.announcements.get(PANEL)?.text).toBe('Hi')
  })
})
