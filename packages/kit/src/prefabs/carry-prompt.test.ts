import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Entity } from '@dcl/sdk/ecs'
import { createItemDisplay, equipItemDisplay, heldBy, setKindLook, setWords } from '../../runtime-modules/carry'
import { PickupItem } from '../../prefabs/pickup-item/scripts/pickup-item'
import { WorkStation } from '../../prefabs/work-station/scripts/work-station'

const host = vi.hoisted(() => {
  type Value = Record<string, unknown>
  type EmoteReply = { success: boolean } | null | undefined
  const stores: Array<Map<number, Value>> = []
  const component = () => {
    const values = new Map<number, Value>()
    stores.push(values)
    return {
      values,
      has: (entity: number) => values.has(entity),
      get: (entity: number) => values.get(entity),
      getOrNull: (entity: number) => values.get(entity) ?? null,
      getMutable: (entity: number) => values.get(entity),
      create: (entity: number, value: Value = {}) => void values.set(entity, value),
      createOrReplace: (entity: number, value: Value = {}) => void values.set(entity, value),
      deleteFrom: (entity: number) => void values.delete(entity),
      setBox: () => {},
      setPbrMaterial: () => {}
    }
  }
  let next = 900
  return {
    component,
    stores,
    animator: component(),
    models: component(),
    attachment: component(),
    name: component(),
    transform: component(),
    textShape: component(),
    visibility: component(),
    systems: [] as Array<() => void>,
    pressed: false,
    timestamp: 0,
    requests: [] as unknown[],
    turn: vi.fn(async (_opts: unknown) => ({ success: true })),
    startMotion: vi.fn<(opts: unknown) => Promise<EmoteReply>>(),
    stopMotion: vi.fn<() => Promise<EmoteReply>>(),
    mobile: false,
    answer: (_reply: unknown): void => {},
    state: {} as Record<string, unknown>,
    hint: (): string => '',
    notice: (): string => '',
    remove: vi.fn<(id: number) => void>(),
    addEntity: () => next++
  }
})

vi.mock('@dcl/sdk/ecs', () => ({
  AvatarMask: { AM_UPPER_BODY: 0 },
  engine: {
    PlayerEntity: 1,
    CameraEntity: 2,
    RootEntity: 0,
    addEntity: host.addEntity,
    removeEntity: host.remove,
    addSystem: (system: () => void) => void host.systems.push(system),
    getComponentOrNull: (name: string) => (name === 'core-schema::Name' ? host.name : null),
    defineComponent: () => host.name,
    getEntitiesWith: (component: { values: Map<number, Record<string, unknown>> }) => [...component.values]
  },
  Transform: host.transform,
  Animator: host.animator,
  TextShape: host.textShape,
  VisibilityComponent: host.visibility,
  PlayerIdentityData: { getOrNull: (entity: number) => (entity === 1 ? { address: '0xAda' } : null) },
  AvatarAttach: host.attachment,
  Billboard: host.component(),
  GltfContainer: host.models,
  InputModifier: host.component(),
  Material: host.component(),
  MeshRenderer: host.component(),
  AvatarAnchorPointType: { AAPT_RIGHT_HAND: 1 },
  BillboardMode: { BM_Y: 2, BM_ALL: 7 },
  InputAction: { IA_PRIMARY: 1, IA_SECONDARY: 2, IA_JUMP: 3 },
  PointerEventType: { PET_UP: 0, PET_DOWN: 1 },
  Schemas: { String: 'string' },
  inputSystem: {
    getInputCommand: (action: number, type: number) =>
      host.pressed && action === 1 && type === 1 ? { timestamp: host.timestamp } : null,
    isTriggered: (action: number, type: number) => host.pressed && action === 1 && type === 1,
    isPressed: () => false
  }
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => false }))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => host.mobile }))
vi.mock('~system/RestrictedActions', () => ({ movePlayerTo: host.turn, triggerSceneEmote: host.startMotion, stopEmote: host.stopMotion }))
vi.mock('../../runtime-modules/game', () => ({
  game: {
    state: host.state,
    now: () => 1000,
    onBroadcast: () => () => {},
    request: (name: string, data: unknown) => {
      host.requests.push({ name, data })
      return new Promise((resolve) => { host.answer = resolve })
    }
  },
  reportProblem: (name: string, message: string) => {
    throw new Error(`${name}: ${message}`)
  }
}))
vi.mock('../../runtime-modules/interactHint', () => ({
  mountInteractHint: (read: () => string, id = 'interact-hint') => {
    if (id === 'interact-hint') host.hint = read
    else host.notice = read
    return () => {}
  }
}))
vi.mock('../../runtime-modules/hudLayout', () => ({ declareTouchButtons: () => () => {} }))
vi.mock('../../runtime-modules/actionIcons', () => ({ actionIcon: (name: string) => name }))

const CRATE = 512 as Entity
const WINDOW = 513 as Entity
const BOARD = 514 as Entity
const COUNTER = 515 as Entity
const LEVEL = { x: 0, y: 0, z: 0, w: 1 }
const ONE = { x: 1, y: 1, z: 1 }

function place(entity: number, x: number, z: number, name?: string): void {
  if (name !== undefined) host.name.create(entity, { value: name })
  host.transform.create(entity, { position: { x, y: 0, z }, rotation: LEVEL, scale: ONE })
}

function kitchen(): void {
  place(CRATE, 0, -6, 'Tomato Crate')
  place(WINDOW, 4, 0, 'Serving Window')
  place(BOARD, 5.5, 0, 'Chopping Board')
  new PickupItem('', CRATE, 'Tomato', 'endless').start()
  new WorkStation('', WINDOW, 'counter', '', 3, 'Chopped Tomato').start()
  new WorkStation('', BOARD, 'hold to work', 'Tomato > Chopped Tomato').start()
  host.state.carry = { items: { 'tomato crate#1': { kind: 'Tomato', at: 'hand', who: '0xada' } }, stations: {}, n: 1 }
}

function tick(): void {
  for (const system of [...host.systems]) system()
  host.pressed = false
}

// one frame for carry's view of the synced state, one for the HUD hint
function standAt(x: number, z: number): void {
  place(1, x, z)
  tick()
  tick()
}

function pressE(): void {
  host.timestamp++
  host.pressed = true
  tick()
}

beforeEach(() => {
  for (const store of host.stores) store.clear()
  host.systems.length = 0
  host.requests.length = 0
  host.remove.mockClear()
  host.mobile = false
  host.turn.mockClear()
  host.startMotion.mockReset().mockResolvedValue({ success: true })
  host.stopMotion.mockReset().mockResolvedValue({ success: true })
  for (const key of Object.keys(host.state)) delete host.state[key]
  const globals = globalThis as unknown as Record<string, unknown>
  delete globals.__dclCarry_v1
  delete globals.__dclInteract_v1
})

describe('decorative copies of item models', () => {
  it('carries a placed GLB by entity without requiring a registered item kind', () => {
    place(BOARD, 3, 1, 'Dog')
    expect(createItemDisplay(BOARD, COUNTER, ONE)).toBeNull()
    host.models.create(BOARD, { src: 'models/dog.glb', visibleMeshesCollisionMask: 3 })
    const held = createItemDisplay(BOARD, COUNTER, ONE, 0.6)!
    expect(host.models.get(held.root)).toEqual({ src: 'models/dog.glb', visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    expect(host.transform.get(held.root)).toMatchObject({ parent: COUNTER, position: ONE, scale: { x: 0.6, y: 0.6, z: 0.6 } })
    expect(host.transform.get(BOARD)).toMatchObject({ position: { x: 3, y: 0, z: 1 } })
    held.remove()
    held.remove()
    expect(host.remove.mock.calls).toEqual([[held.root]])
  })

  it('can show a custom result without copying a dispenser or adding gameplay', () => {
    place(CRATE, 0, -6, 'Supply')
    host.models.create(CRATE, { src: 'models/crate.glb' })
    new PickupItem('', CRATE, 'Vase', 'endless').start()
    const position = { x: 0, y: 1, z: 0 }
    const display = () => createItemDisplay('vase', COUNTER, position, 2)
    expect(display()).toBeNull()
    place(BOARD, 3, 1, 'Item art')
    new PickupItem('', BOARD, 'Vase', 'look only').start()
    expect(display()).toBeNull()
    host.models.create(BOARD, { src: 'models/vase.glb', visibleMeshesCollisionMask: 3 })
    const result = display()!
    expect(host.models.get(result.root)).toEqual({ src: 'models/vase.glb', visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
    expect(host.transform.get(result.root)).toMatchObject({ parent: COUNTER, position, scale: { x: 2, y: 2, z: 2 } })
    expect(host.visibility.has(result.root)).toBe(false)
    expect(host.requests).toEqual([])
    result.remove()
    result.remove()
    expect(host.remove.mock.calls).toEqual([[result.root]])
  })

  it('equips a registered starting tool before inventory updates and releases both entities on upgrade', () => {
    expect(equipItemDisplay('absent')).toBeNull()
    expect(host.remove).toHaveBeenCalledOnce()
    host.remove.mockClear()
    setKindLook('starter', 'models/starter.glb')
    const item = equipItemDisplay('starter')!
    const parent = host.transform.get(item.root)?.parent
    expect(host.attachment.get(Number(parent))).toMatchObject({ anchorPointId: 1 })
    expect(host.models.get(item.root)).toMatchObject({ src: 'models/starter.glb' })
    item.remove()
    item.remove()
    expect(host.remove.mock.calls).toEqual([[item.root], [parent]])
    setKindLook('upgrade', 'models/upgrade.glb')
    const next = equipItemDisplay('upgrade', 1.2, 'other')!
    expect(host.models.get(next.root)).toMatchObject({ src: 'models/upgrade.glb' })
    expect(host.attachment.get(Number(host.transform.get(next.root)?.parent))).toMatchObject({ avatarId: 'other' })
  })

  it('uses a registered GLB without an item and skips invalid scales', () => {
    setKindLook('Pearl', 'models/pearl.glb')
    expect(createItemDisplay('Pearl', COUNTER, ONE, 0)).toBeNull()
    const display = createItemDisplay('Pearl', COUNTER, ONE)!
    expect(host.models.get(display.root)).toMatchObject({ src: 'models/pearl.glb' })
  })
})

describe('E at a station that refuses the held item', () => {
  it('goes to a station in reach that takes the item, though the refusing one is nearer', () => {
    kitchen()
    // 1 m from the window, 1.2 m from the board
    standAt(4.6, -0.8)
    expect(host.hint()).toBe('[E] Put down Tomato')
    pressE()
    expect(host.requests).toEqual([{ name: 'carry.act', data: { type: 'put', station: 'chopping board' } }])
    expect(host.textShape.values.size).toBe(0)
  })

  it('keeps the item in hand and says why when no station in reach takes it', () => {
    kitchen()
    // only the window is in reach
    standAt(2.5, -0.8)
    expect(host.hint()).toBe('Tomato does not go here')
    pressE()
    expect(host.hint()).toBe('Tomato does not go here')
    expect(host.requests).toEqual([])
    expect(heldBy('0xAda')).toEqual({ item: 'tomato crate#1', kind: 'Tomato' })
  })

  it('says why when it keeps the prompt for its own work, though a station in reach takes the item', () => {
    place(CRATE, 0, -6, 'Lettuce Crate')
    place(BOARD, 5.5, 0, 'Chopping Board')
    place(COUNTER, 3.5, 0, 'Counter')
    new PickupItem('', CRATE, 'Lettuce', 'endless').start()
    new WorkStation('', BOARD, 'hold to work', 'Tomato > Chopped Tomato').start()
    new WorkStation('', COUNTER, 'counter').start()
    host.state.carry = {
      items: {
        'lettuce crate#1': { kind: 'Lettuce', at: 'hand', who: '0xada' },
        'tomato crate#2': { kind: 'Tomato', at: 'station', station: 'chopping board' }
      },
      stations: { 'chopping board': { item: 'tomato crate#2', work: 0 } },
      n: 2
    }
    // 0.8 m from the board, which holds a Tomato, and 1.5 m from the counter
    standAt(4.9, -0.5)
    expect(host.hint()).toBe('[F] Chop Tomato   Something is already here')
    pressE()
    expect(host.notice()).toBe('Something is already here')
    expect(host.requests).toEqual([])
  })
})

describe("a game's words", () => {
  // keyed by the words the scene was made with; a word a table lacks shows as given
  const words: Record<string, Record<string, string>> = {
    en: {},
    es: {
      Tomato: 'Tomate',
      'Put down': 'Dejar {item} aquí',
      Take: 'Tomar',
      Chop: 'Picar',
      'Pick up': 'Coger',
      '{item} does not go here': '{item} no va aquí',
      'Move closer': 'Acércate'
    }
  }

  it("shows a station's and a pickup's prompt in the language the game has now", () => {
    let language = 'es'
    setWords((text) => words[language][text])
    kitchen()
    // only the board is in reach
    standAt(6.5, 0)
    expect(host.hint()).toBe('[E] Dejar Tomate aquí')
    host.state.carry = { items: {}, stations: {}, n: 1 }
    standAt(0, -5)
    expect(host.hint()).toBe('[E] Coger Tomate')
    language = 'en'
    tick()
    expect(host.hint()).toBe('[E] Pick up Tomato')
  })

  it('says a refusal in those words, and keeps the given ones for recipes, requests and reads', () => {
    setWords((text) => words.es[text])
    kitchen()
    // only the window, which takes only Chopped Tomato, is in reach
    standAt(2.5, -0.8)
    pressE()
    expect(host.hint()).toBe('Tomate no va aquí')
    expect(heldBy('0xAda')?.kind).toBe('Tomato')
    standAt(6.5, 0)
    pressE()
    expect(host.requests).toEqual([{ name: 'carry.act', data: { type: 'put', station: 'chopping board' } }])
    tick()
    // the board offers its work only because its recipe matched the given kind
    expect(host.hint()).toBe('[E] Tomar Tomate   [F] Picar Tomate')
  })

  it('says a line whose words leave out {item} without the kind', () => {
    const table: Record<string, string> = { ...words.es, '{item} does not go here': 'Esto no va aquí' }
    setWords((text) => table[text])
    kitchen()
    standAt(2.5, -0.8)
    pressE()
    expect(host.hint()).toBe('Esto no va aquí')
  })

  it('shows a word whose lookup throws as given, and logs that once', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    setWords((text) => {
      if (text === 'Tomato') throw new Error('no Tomato yet')
      return words.es[text]
    })
    kitchen()
    standAt(6.5, 0)
    tick()
    expect(host.hint()).toBe('[E] Dejar Tomato aquí')
    expect(logged).toHaveBeenCalledTimes(1)
    logged.mockRestore()
  })

  it("says the server's refusal in those words", async () => {
    setWords((text) => words.es[text])
    kitchen()
    standAt(6.5, 0)
    pressE()
    host.answer({ ok: false, message: 'Move closer' })
    await Promise.resolve()
    expect(host.notice() || host.hint()).toBe('Acércate')
  })
})

it.each([true, false])('keeps the supply fixture in place and copies the item to hands and stations, look first: %s', lookFirst => {
  function look() {
    place(COUNTER, 9, 9, 'Loose fruit')
    host.models.create(COUNTER, { src: 'fruit.glb' })
    const item = new PickupItem('', COUNTER, ' tomato ', 'look only')
    item.heldScale = 0.8
    item.start()
  }
  if (lookFirst) look()
  kitchen()
  host.models.create(CRATE, { src: 'fixture.glb' })
  if (!lookFirst) look()
  standAt(5.5, 0)
  const copies = () => [...host.models.values.entries()].filter(([id]) => id >= 900)
  expect(copies().map(([, model]) => model.src)).toEqual(['fruit.glb'])
  expect(host.transform.get(copies()[0][0])?.scale).toMatchObject({ x: 0.8 })
  host.state.carry = { items: { fruit: { kind: 'Tomato', at: 'station', station: 'chopping board' } },
    stations: { 'chopping board': { item: 'fruit', work: 0 } }, n: 2 }
  tick()
  expect(copies().map(([, model]) => model.src)).toEqual(['fruit.glb', 'fruit.glb'])
  expect(host.models.get(CRATE)?.src).toBe('fixture.glb')
})

describe('carry pose', () => {
  async function hold(who?: string) {
    host.state.carry = { items: who ? { crate: { kind: 'Crate', at: 'hand', who } } : {}, stations: {}, n: who ? 1 : 2 }
    tick()
    await new Promise(resolve => setTimeout(resolve, 0))
  }

  it('poses the arms of the local holder only, until the item leaves the hands', async () => {
    place(CRATE, 5, 0, 'Crate')
    const item = new PickupItem('custom/pickup_item/scripts', CRATE, 'Crate')
    item.holdPose = 'both hands'
    item.start()
    standAt(0, 0)
    await hold('someone')
    expect(host.startMotion).not.toHaveBeenCalled()
    await hold('0xada')
    await hold('0xada')
    expect(host.startMotion).toHaveBeenCalledOnce()
    expect(host.startMotion).toHaveBeenCalledWith({ src: 'custom/pickup_item/emotes/Carry_Both_Hands_emote.glb', loop: true, mask: 0 })
    await hold()
    expect(host.stopMotion).toHaveBeenCalledOnce()
  })
})

describe('work station avatar motion', () => {
  function prepare(motion: 'chop' | 'stir', faceWork = false): void {
    place(BOARD, 0, 0, 'Board')
    const board = new WorkStation('custom/work_station/scripts', BOARD, 'hold to work', 'Herbs > Garnish')
    board.faceWork = faceWork
    board.workAnimation = motion
    board.start()
    standAt(0, -0.4)
  }

  async function work(by?: string): Promise<void> {
    host.state.carry = {
      items: { herbs: { kind: 'Herbs', at: 'station', station: 'board' } },
      stations: { board: { item: 'herbs', work: 100, ...(by ? { by, since: 900 } : {}) } }, n: 1
    }
    tick()
    await new Promise(resolve => setTimeout(resolve, 0))
  }

  it('plays only on the active worker and stops on release or reset', async () => {
    prepare('chop')
    await work('someone')
    await work()
    expect(host.startMotion).not.toHaveBeenCalled()
    await work('0xada')
    await work('0xada')
    expect(host.startMotion).toHaveBeenCalledTimes(1)
    expect(host.turn).not.toHaveBeenCalled()
    expect(host.startMotion).toHaveBeenCalledWith({ src: 'custom/work_station/emotes/Chop_emote.glb', loop: true })
    await work()
    expect(host.stopMotion).toHaveBeenCalledTimes(1)
    await work('0xada')
    host.state.carry = { items: {}, stations: {}, n: 2 }
    tick()
    await Promise.resolve()
    expect(host.stopMotion).toHaveBeenCalledTimes(2)
  })

  it.each([undefined, null])('stops the mobile worker on release when the emote reply is %s', async reply => {
    host.mobile = true
    host.startMotion.mockResolvedValueOnce(reply)
    host.stopMotion.mockResolvedValueOnce(reply)
    prepare('chop')
    await work('0xada')
    await work('0xada')
    await work()
    expect(host.startMotion).toHaveBeenCalledOnce()
    expect(host.stopMotion).toHaveBeenCalledOnce()
  })

  it('faces an opted-in station from the current feet once for local work only', async () => {
    prepare('chop', true)
    standAt(-0.4, -0.8)
    await work('someone')
    expect(host.turn).not.toHaveBeenCalled()
    await work('0xada')
    await work('0xada')
    expect(host.turn).toHaveBeenCalledOnce()
    expect(host.turn).toHaveBeenCalledWith({
      newRelativePosition: { x: -0.4, y: 0, z: -0.8 }, avatarTarget: { x: 0, y: 0, z: 0 }
    })
    expect(host.startMotion).toHaveBeenCalledOnce()
  })

  it('ignores a late turn after release and still works if turning fails', async () => {
    prepare('stir', true)
    let finish = () => {}
    host.turn.mockImplementationOnce(() => new Promise(resolve => { finish = () => resolve({ success: true }) }))
    await work('0xada')
    await work()
    finish()
    await work()
    expect(host.startMotion).not.toHaveBeenCalled()
    host.turn.mockRejectedValueOnce(Error('unavailable'))
    await work('0xada')
    expect(host.startMotion).toHaveBeenCalledOnce()
  })

  it('loops a direct child for every observer and returns to rest on release and reset', async () => {
    place(BOARD, 0, 0, 'Board')
    host.transform.create(700, { parent: BOARD })
    const board = new WorkStation('custom/work_station/scripts', BOARD, 'hold to work', 'Herbs > Garnish')
    board.workAnimation = 'chop'
    board.workClip = 'Press'
    board.start()
    standAt(0, -0.4)
    const rest = { states: [{ clip: 'Press', playing: true, speed: 0, shouldReset: true }] }
    const active = { states: [{ clip: 'Press', playing: true, speed: 1, loop: true }] }
    expect(host.animator.get(700)).toMatchObject(rest)
    await work('someone')
    const first = host.animator.get(700)
    expect(first).toMatchObject(active)
    expect(host.startMotion).not.toHaveBeenCalled()
    await work('someone')
    expect(host.animator.get(700)).toBe(first)
    await work()
    expect(host.animator.get(700)).toMatchObject(rest)
    await work('0xada')
    expect(host.animator.get(700)).toMatchObject(active)
    expect(host.startMotion).toHaveBeenCalledOnce()
    host.state.carry = { items: {}, stations: {}, n: 2 }
    tick()
    expect(host.animator.get(700)).toMatchObject(rest)
  })

  it('runs timed equipment without an avatar and stops for the finished product', async () => {
    place(BOARD, 0, 0, 'Board')
    host.transform.create(700, { parent: BOARD })
    const board = new WorkStation('', BOARD, 'timed', 'Herbs > Garnish')
    board.workClip = 'Spin'
    board.start()
    standAt(0, -0.4)
    host.state.carry = {
      items: { herbs: { kind: 'Herbs', at: 'station', station: 'board' } },
      stations: { board: { item: 'herbs', work: 0, since: 900 } }, n: 1
    }
    tick()
    expect(host.animator.get(700)).toMatchObject({ states: [{ clip: 'Spin', speed: 1, loop: true }] })
    expect(host.startMotion).not.toHaveBeenCalled()
    host.state.carry = {
      items: { herbs: { kind: 'Garnish', at: 'station', station: 'board' } },
      stations: { board: { item: 'herbs', work: 0 } }, n: 2
    }
    tick()
    expect(host.animator.get(700)).toMatchObject({ states: [{ clip: 'Spin', speed: 0 }] })
  })

  it('waits for a pending stop before resuming', async () => {
    prepare('stir')
    await work('0xada')
    let release = () => {}
    host.stopMotion.mockImplementationOnce(() => new Promise(resolve => { release = () => resolve({ success: true }) }))
    await work()
    await work('0xada')
    expect(host.startMotion).toHaveBeenCalledTimes(1)
    release()
    await work('0xada')
    expect(host.startMotion).toHaveBeenCalledTimes(2)
    expect(host.startMotion).toHaveBeenLastCalledWith({ src: 'custom/work_station/emotes/Stir_emote.glb', loop: true })
  })
})
