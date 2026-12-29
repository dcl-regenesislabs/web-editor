import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('~system/EngineApi', () => ({ crdtSendToRenderer: vi.fn(async () => ({ data: [] })) }))

// The three game-kit prefabs booted the way a scene runs them: the real shared
// `game` module under a mutable isServer, one placed script class, and the
// engine ticked by hand. The pure halves (flow arithmetic, health map,
// board reader) are covered in packages/ui/src/prefabs/builtin-kit.test.ts —
// what only shows up here is the WIRING: which callbacks a piece registers,
// what it publishes into game.state, and what it broadcasts to every client.
//
// Every script now branches on isServer() inside start(), so the role is set
// BEFORE a script is built, never after: a script started as a client registers
// the client half and nothing else, for the rest of the run.
//
// The mock host is the one from game-module.test.ts, trimmed to what these three
// touch. vi.mock factories are hoisted, so it cannot be shared through an import.
const host = vi.hoisted(() => {
  const systems: Array<{ fn: (dt: number) => void; name: string }> = []
  const registered: string[] = []
  const subs = new Map<string, Array<(value: unknown, context?: { from: string }) => void>>()
  const sent: Array<{ name: string; value: unknown; opts?: unknown }> = []
  const synced: Array<{ entity: number; componentIds: number[]; syncId: number | undefined }> = []
  const components = new Map<string, FakeComponent>()
  const pointer: Array<{ entity: number; fn: () => void }> = []
  let server = false
  let nextEntity = 900

  interface FakeComponent {
    componentId: number
    componentName: string
    values: Map<number, Record<string, unknown>>
    guards: Map<number, (change: { entity: number; newValue: unknown; senderAddress: string }) => boolean>
    create(entity: number, value?: Record<string, unknown>): void
    createOrReplace(entity: number, value?: Record<string, unknown>): void
    get(entity: number): Record<string, unknown>
    getOrNull(entity: number): Record<string, unknown> | null
    getMutable(entity: number): Record<string, unknown>
    getMutableOrNull(entity: number): Record<string, unknown> | null
    has(entity: number): boolean
    validateBeforeChange(...args: unknown[]): void
    globalGuard?: (change: { entity: number; newValue: unknown; senderAddress: string }) => boolean
  }

  function define(name: string): FakeComponent {
    const values = new Map<number, Record<string, unknown>>()
    const guards = new Map<number, (change: { entity: number; newValue: unknown; senderAddress: string }) => boolean>()
    const definition: FakeComponent = {
      componentId: components.size + 1,
      componentName: name,
      values,
      guards,
      create: (entity, value = {}) => void values.set(entity, { ...value }),
      createOrReplace: (entity, value = {}) => void values.set(entity, { ...value }),
      get: (entity) => values.get(entity) ?? {},
      getOrNull: (entity) => values.get(entity) ?? null,
      getMutable: (entity) => {
        const existing = values.get(entity) ?? {}
        values.set(entity, existing)
        return existing
      },
      getMutableOrNull: (entity) => values.get(entity) ?? null,
      has: (entity) => values.has(entity),
      validateBeforeChange: (...args: unknown[]) => {
        // two real overloads, and BOTH must be recorded: the per-entity form
        // (entity, cb) guards entities this run created; the component-global
        // form (cb) is the only thing covering an entity the SDK mints for an
        // id it has never seen — which is how a forged fact would arrive
        if (typeof args[0] === 'number' && typeof args[1] === 'function') {
          guards.set(
            args[0],
            args[1] as (change: { entity: number; newValue: unknown; senderAddress: string }) => boolean
          )
        } else if (typeof args[0] === 'function') {
          definition.globalGuard = args[0] as (change: {
            entity: number
            newValue: unknown
            senderAddress: string
          }) => boolean
        }
      }
    }
    components.set(name, definition)
    return definition
  }

  const engine = {
    PlayerEntity: 1,
    defineComponent: (name: string) => define(name),
    getComponentOrNull: (name: string) => components.get(name) ?? null,
    getEntityState: () => 0,
    addEntity: () => ++nextEntity,
    removeEntity: (entity: number) => {
      for (const definition of components.values()) definition.values.delete(entity)
    },
    addSystem: (fn: (dt: number) => void, _priority: unknown, name: string) => systems.push({ fn, name }),
    removeSystem: (name: string) => {
      const index = systems.findIndex((system) => system.name === name)
      if (index >= 0) systems.splice(index, 1)
    },
    getEntitiesWith: (first: FakeComponent, ...rest: FakeComponent[]) =>
      [...first.values.entries()]
        .filter(([entity]) => rest.every((definition) => definition.values.has(entity)))
        .map(([entity, value]) => [entity, value, ...rest.map((definition) => definition.values.get(entity))])
  }

  // The SDK's predefined components: their module exports must survive reset,
  // so only their contents are cleared and they re-register by name.
  const moved: unknown[] = []
  const identity = define('PlayerIdentityData')
  const transform = define('core::Transform')
  const triggerArea = define('core::TriggerArea')
  const textShape = define('core::TextShape')
  const name = define('core-schema::Name')
  const visibility = define('core::VisibilityComponent')
  const material = define('core::Material')
  const gltf = define('core::GltfContainer')
  const nodeModifiers = define('core::GltfNodeModifiers')
  const persistent = [identity, transform, triggerArea, textShape, name, visibility, material, gltf, nodeModifiers]

  const storage = { world: new Map<string, unknown>(), players: new Map<string, unknown>() }

  return {
    engine,
    systems,
    registered,
    subs,
    sent,
    synced,
    components,
    pointer,
    identity,
    transform,
    triggerArea,
    textShape,
    name,
    visibility,
    material,
    gltf,
    nodeModifiers,
    moved,
    storage,
    isServer: (): boolean => server,
    setServer: (next: boolean): void => void (server = next),
    tick: (dt = 1 / 30): void => {
      for (const system of [...systems]) system.fn(dt)
    },
    deliver: (name: string, value: unknown, context?: { from: string }): void => {
      for (const cb of subs.get(name) ?? []) cb(value, context)
    },
    room: () => ({
      send: (name: string, value: unknown, opts?: unknown) => void sent.push({ name, value, opts }),
      onMessage: (name: string, cb: (value: unknown, context?: { from: string }) => void) => {
        const list = subs.get(name) ?? []
        list.push(cb)
        subs.set(name, list)
      }
    }),
    reset: (): void => {
      systems.length = 0
      registered.length = 0
      subs.clear()
      sent.length = 0
      synced.length = 0
      components.clear()
      pointer.length = 0
      moved.length = 0
      storage.world.clear()
      storage.players.clear()
      server = false
      nextEntity = 900
      for (const definition of persistent) {
        definition.values.clear()
        definition.guards.clear()
        components.set(definition.componentName, definition)
      }
    }
  }
})

vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => false }))
vi.mock('@dcl/sdk/react-ecs', () => ({
  default: { createElement: (component: unknown, props: unknown, ...children: unknown[]) => ({ component, props, children }) },
  UiEntity: 'entity', Label: 'label', ReactEcsRenderer: { addUiRenderer: () => {} }
}))
vi.mock('@dcl/asset-packs', () => ({ getActionEvents: () => ({ emit: () => {} }) }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: host.engine,
  AvatarBase: { getOrNull: () => null },
  EntityState: { Removed: 2 },
  GltfContainer: host.gltf,
  GltfNodeModifiers: host.nodeModifiers,
  PlayerIdentityData: {
    ...host.identity,
    getOrNull: (entity: number) =>
      entity === host.engine.PlayerEntity ? { address: '0xAda' } : host.identity.getOrNull(entity)
  },
  Transform: host.transform,
  TriggerArea: host.triggerArea,
  TextShape: host.textShape,
  Name: host.name,
  VisibilityComponent: host.visibility,
  Material: {
    setPbrMaterial: (entity: number, value: Record<string, unknown>) => host.material.createOrReplace(entity, value),
    Texture: { Common: (texture: unknown) => ({ common: texture }), Avatar: (avatar: unknown) => ({ avatar }) }
  },
  MeshRenderer: { setBox: () => {} },
  MaterialTransparencyMode: { MTM_ALPHA_TEST: 1 },
  TextAlignMode: { TAM_MIDDLE_LEFT: 3, TAM_MIDDLE_CENTER: 4 },
  pointerEventsSystem: {
    onPointerDown: (spec: { entity: number }, fn: () => void) => void host.pointer.push({ entity: spec.entity, fn })
  },
  InputAction: { IA_POINTER: 1 },
  Schemas: {
    Boolean: 'boolean',
    Int: 'int',
    Int64: 'int64',
    String: 'string',
    Map: (spec: unknown) => spec
  }
}))
vi.mock('@dcl/sdk/math', () => ({
  Color3: { create: (r = 0, g = 0, b = 0) => ({ r, g, b }) },
  Color4: { create: (r = 0, g = 0, b = 0, a = 1) => ({ r, g, b, a }) },
  Vector3: {
    One: () => ({ x: 1, y: 1, z: 1 }),
    create: (x = 0, y = 0, z = 0) => ({ x, y, z }),
    add: (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => ({
      x: a.x + b.x,
      y: a.y + b.y,
      z: a.z + b.z
    }),
    // tests place zones and avatars unrotated at the scene root
    rotate: (v: { x: number; y: number; z: number }) => ({ ...v })
  }
}))
vi.mock('@dcl/sdk/network', () => ({
  isServer: () => host.isServer(),
  syncEntity: (entity: number, componentIds: number[], syncId?: number) =>
    void host.synced.push({ entity, componentIds, syncId }),
  registerMessages: (schemas: Record<string, unknown>) => {
    host.registered.push(...Object.keys(schemas))
    return host.room()
  }
}))
vi.mock('@dcl/sdk/network/message-bus-sync', () => ({
  AUTH_SERVER_PEER_ID: '0x0000000000000000000000000000000000000000'
}))
vi.mock('@dcl/sdk/server', () => ({
  Storage: {
    get: async (key: string) => host.storage.world.get(key) ?? null,
    set: async (key: string, value: unknown) => {
      host.storage.world.set(key, value)
      return true
    },
    player: {
      get: async (address: string, key: string) => host.storage.players.get(`${address}|${key}`) ?? null,
      set: async (address: string, key: string, value: unknown) => {
        host.storage.players.set(`${address}|${key}`, value)
        return true
      }
    }
  }
}))
// Preview is the realm the editor plays in, and the realm the ladder line the
// Game strip reads is gated on.
const realm = vi.hoisted(() => ({ isPreview: true }))
vi.mock('~system/Runtime', () => ({ getRealm: async () => ({ realmInfo: { ...realm } }) }))

vi.mock('~system/RestrictedActions', () => ({
  movePlayerTo: async (spec: unknown) => void host.moved.push(spec)
}))

interface Script {
  start(): void
  update(dt: number): void
}

interface GameFlowModule {
  GameFlow: new (
    src: string,
    entity: number,
    roundSeconds?: number,
    countdownSeconds?: number,
    intermissionSeconds?: number,
    minPlayers?: number,
    startsWhen?: 'Start button' | 'enough players',
    endsWhen?: 'timer' | 'script' | 'objective',
    boardKey?: string
  ) => Script
}

interface HealthModule {
  HealthRespawn: new (
    src: string,
    entity: number,
    respawnAt?: number,
    maxHealth?: number,
    dieBelowHeight?: number,
    respawnDelay?: number,
    protectionSeconds?: number
  ) => Script
  damage(player: string, amount: number): void
  heal(player: string, amount: number): void
  kill(player: string): void
  lifeOf(player: string): { dead: boolean; deaths: number }
  healthOf(player: string): number
}

interface RunsModule {
  createRun(config: {
    id: string; startArea: string; finishArea: string; startPosition: { x: number; y: number; z: number }
    checkpoints: Array<{ area: string; position: { x: number; y: number; z: number } }>; collectibles: string[]
  }): void
  runOf(id: string, player: string): { phase: string; checkpoint: number; collected: string[]; bestMs: number | null; attempt: number }
}

interface RespawnModule {
  ensureCourseRespawn(move: (position: { x: number; y: number; z: number }) => void): void
  setRespawnPoint(player: string, position: { x: number; y: number; z: number }): void
  respawnPlayer(player: string): void
}

interface LeaderboardModule {
  Leaderboard: new (
    src: string,
    entity: number,
    title?: string,
    boardKey?: string,
    sort?: 'desc' | 'asc',
    rows?: number,
    source?: 'State key' | 'Run best times',
    courseId?: string
  ) => Script
}

interface GameHandle {
  readonly state: Record<string, unknown>
  readonly saved: { get<T = unknown>(key: string): T | undefined }
  setState(patch: Record<string, unknown>): void
  onRequest(name: string, fn: (data: unknown, player: string) => unknown): void
  newRound(): { number: number }
  now(): number
}

interface HuntModule {
  newMatch(round: string, players: string[], disguises: string[], config: { hideMs: number; huntMs: number; hits: number }, nowMs: number, random: () => number): object
  refuseHit(check: object): string | null
}

const GLOBAL_KEYS = [
  '__dclGame_v1',
  '__dclServerLife_v1',
  '__dclProtectedSync_v1',
  '__dclServerState_v1',
  '__dclPlayerStoreKeys_v1',
  '__dclSpawner_v1',
  '__dclOutcomes_v1',
  '__dclCarry_v1',
  '__dclEnemies_v1'
]

// Every deadline in the kit is `game.now()`, which is Date.now() on the server —
// so a test that wants a countdown to expire moves the clock rather than sleeping.
const realNow = Date.now
let clockOffsetMs = 0

beforeEach(() => {
  host.reset()
  realm.isPreview = true
  vi.resetModules()
  clockOffsetMs = 0
  vi.spyOn(Date, 'now').mockImplementation(() => realNow.call(Date) + clockOffsetMs)
  const globals = globalThis as unknown as Record<string, unknown>
  for (const key of GLOBAL_KEYS) delete globals[key]
})

afterEach(() => {
  vi.restoreAllMocks()
})

function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

// Every kit script reaches `game` through `~runtime/game`, which resolves to this
// master — one module instance shared by the whole scene, so the handle a test
// holds is the one the scripts under test are talking to.
async function sharedGame(): Promise<GameHandle> {
  const module = await vi.importActual<{ game: GameHandle }>('../runtime-modules/game')
  return module.game
}

// Presence, playerData restores and green handlers are all awaited chains behind
// a tick, so a test advances the world rather than calling one tick and hoping.
async function pump(times = 1, dt = 0.25): Promise<void> {
  for (let i = 0; i < times; i++) {
    clockOffsetMs += Math.round(dt * 1000)
    host.tick(dt)
    await settle()
  }
}

/** Run the server's boot pipeline and land round 1. The role is already set. */
async function boot(): Promise<void> {
  host.setServer(true)
  await pump(1, 1 / 30)
}

/**
 * One call made the way the other peer would make it. The role is read live from
 * the SDK now, so flipping the host's answer around a direct method call is what
 * a second peer is, short of a second module registry.
 */
function asClient<T>(run: () => T): T {
  const was = host.isServer()
  host.setServer(false)
  try {
    return run()
  } finally {
    host.setServer(was)
  }
}

function join(entity: number, address: string): void {
  host.identity.create(entity, { address })
}

// The door a test writes synced state through: setState outside a handler throws
// by design, so seeding state means making a request like a client does.
const SEED = 'seedForTest'
let asks = 0

function armSeed(game: GameHandle): void {
  game.onRequest(SEED, (data) => game.setState(data as Record<string, unknown>))
}

async function seed(patch: Record<string, unknown>): Promise<void> {
  host.deliver(
    'game.rpc.req',
    { id: `seed-${++asks}`, method: SEED, body: JSON.stringify(JSON.stringify(patch)) },
    { from: '0xAda' }
  )
  await settle()
}

describe('Game Flow', () => {
  // These tests start rounds as soon as enough players are in; the Start button has its own below.
  async function place(
    roundSeconds?: number,
    countdownSeconds?: number,
    intermissionSeconds?: number,
    minPlayers?: number,
    endsWhen?: 'timer' | 'script' | 'objective',
    startsWhen: 'Start button' | 'enough players' = 'enough players'
  ): Promise<{ flow: Script; game: GameHandle }> {
    host.setServer(true)
    const game = await sharedGame()
    const module = await vi.importActual<GameFlowModule>('../prefabs/game-flow/scripts/game-flow')
    return { flow: new module.GameFlow('custom/game_flow/scripts', 4, roundSeconds, countdownSeconds, intermissionSeconds, minPlayers, startsWhen, endsWhen), game }
  }

  function press(from: string): void {
    host.deliver(
      'game.rpc.req',
      { id: `start-${++asks}`, method: 'gameFlow.start', body: JSON.stringify(JSON.stringify({})) },
      { from }
    )
  }

  // The editor's Play is a player entering the scene; it must not start the game.
  it('waits for Start with the players in, and Start counts the rounds from 1', async () => {
    const { flow, game } = await place(300, 1, 10, 1, 'timer', 'Start button')
    flow.start()
    await boot()
    join(700, '0xAda')
    await pump(12)
    expect(flowFact(game)).toMatchObject({ phase: 'lobby', endsAtMs: 0, round: 0, present: 1 })

    press('0xAda')
    await settle()
    expect(flowFact(game).endsAtMs).toBeGreaterThan(0)
    await pump(12)
    expect(flowFact(game)).toMatchObject({ phase: 'round', round: 1 })
  })

  // The editor's Stop is the last player leaving; the next Play must find a fresh lobby,
  // not the round the server was in, even when the server stayed awake in between.
  it('goes back to the lobby at round 0 when the last player leaves', async () => {
    const { flow, game } = await place(300, 1, 10, 1, 'timer', 'Start button')
    flow.start()
    await boot()
    join(700, '0xAda')
    await pump(2)
    press('0xAda')
    await settle()
    await pump(12)
    expect(flowFact(game)).toMatchObject({ phase: 'round', round: 1 })

    host.identity.values.delete(700)
    await pump(2)
    expect(flowFact(game)).toMatchObject({ phase: 'lobby', endsAtMs: 0, round: 0, present: 0 })

    join(701, '0xAda')
    await pump(12)
    expect(flowFact(game)).toMatchObject({ phase: 'lobby', endsAtMs: 0, round: 0 })
  })

  function flowFact(game: GameHandle): { phase: string; endsAtMs: number; round: number; present: number } {
    return game.state.flow as { phase: string; endsAtMs: number; round: number; present: number }
  }

  it('waits in a parked lobby until the scene has enough players', async () => {
    const { flow, game } = await place(300, 10, 10, 2)
    flow.start()
    await boot()
    expect(flowFact(game)).toMatchObject({ phase: 'lobby', endsAtMs: 0, round: 0, present: 0 })

    join(700, '0xAda')
    await pump(3)
    expect(flowFact(game)).toMatchObject({ phase: 'lobby', endsAtMs: 0, present: 1 })

    join(701, '0xBob')
    await pump(3)
    expect(flowFact(game).phase).toBe('lobby')
    expect(flowFact(game).present).toBe(2)
    expect(flowFact(game).endsAtMs).toBeGreaterThan(game.now())
  })

  // The boot round is the lobby's round; only a round somebody started is played.
  it('never counts the round the scene boots into as round 1', async () => {
    const { flow, game } = await place(300, 1, 10, 1)
    flow.start()
    await boot()
    expect((game.state.round as { number: number }).number).toBe(1)
    expect(flowFact(game)).toMatchObject({ phase: 'lobby', round: 0 })

    join(700, '0xAda')
    await pump(12)
    expect(flowFact(game)).toMatchObject({ phase: 'round', round: 1 })
    expect((game.state.round as { number: number }).number).toBe(2)
  })

  it('closes a timed round on its deadline, announces the winners, then runs the next', async () => {
    const { flow, game } = await place(2, 1, 5, 1)
    armSeed(game)
    flow.start()
    await boot()
    join(700, '0xAda')
    await pump(10)
    await seed({ leaderboard: [{ player: '0xada', score: 9 }] })
    expect(flowFact(game)).toMatchObject({ phase: 'round', round: 1 })

    host.sent.length = 0
    await pump(9)
    expect(flowFact(game)).toMatchObject({ phase: 'intermission', round: 1 })
    const broadcast = host.sent.find((message) => message.name === 'game.broadcast')
    expect(broadcast?.value).toMatchObject({ name: 'announce' })
    expect(String((broadcast?.value as { body: string }).body)).toContain('Round over')

    // the loop keeps going: the exact tick a phase flips is arithmetic, so the
    // assertion is that round 2 was reached, not which tick reached it
    const seen = new Set<string>()
    for (let i = 0; i < 30; i++) {
      await pump(1)
      seen.add(`${flowFact(game).phase}-${flowFact(game).round}`)
    }
    expect([...seen]).toContain('round-2')
  })

  // §12 #3: round length is a ceiling and a script's newRound owns the end. The
  // two must not both close one round — and the piece that did not close it says
  // nothing, because the script that did writes its own podium.
  it('follows a script that ends the round early, without a podium of its own', async () => {
    const { flow, game } = await place(600, 1, 1, 1, 'script')
    // the creator's own server handler, the shape §12 #3 sanctions
    game.onRequest('endItNow', () => game.newRound())
    flow.start()
    await boot()
    join(700, '0xAda')
    await pump(12)
    expect(flowFact(game)).toMatchObject({ phase: 'round', round: 1 })

    host.sent.length = 0
    host.deliver(
      'game.rpc.req',
      { id: 'end-1', method: 'endItNow', body: JSON.stringify(JSON.stringify({})) },
      { from: '0xAda' }
    )
    await settle()
    await pump(2)

    // the script owned the end; the ceiling never fired a second one, and no
    // podium went out beside the one the closing script sends
    expect(flowFact(game)).toMatchObject({ phase: 'round', round: 2 })
    expect(host.sent.filter((message) => message.name === 'game.broadcast')).toHaveLength(0)
  })

  // BL4: the ceiling used to end the round through the timer path, so a script's
  // own close — payout, podium, teleport home — never ran, and nothing said so.
  it('routes the ceiling through a new round in script mode, saying so once', async () => {
    const logs: string[] = []
    vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => void logs.push(args.join(' ')))
    const { flow, game } = await place(2, 1, 5, 1, 'script')
    flow.start()
    await boot()
    join(700, '0xAda')
    await pump(10)
    expect(flowFact(game)).toMatchObject({ phase: 'round', round: 1 })

    host.sent.length = 0
    const phases = new Set<string>()
    for (let i = 0; i < 12; i++) {
      await pump(1)
      phases.add(flowFact(game).phase)
    }

    // the ceiling started the next round the way a script would, rather than
    // parking the game in an intermission the script knows nothing about
    expect([...phases]).toEqual(['round'])
    expect(flowFact(game).round).toBeGreaterThanOrEqual(2)
    expect(host.sent.filter((message) => message.name === 'game.broadcast')).toHaveLength(0)

    const said = logs.filter((line) => line.includes('time ceiling'))
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('[server] Game Flow:')
    expect(said[0]).toContain('game.newRound()')
  })

  it('holds an untimed objective open for late joiners until the game completes it', async () => {
    const { flow, game } = await place(2, 1, 1, 1, 'objective')
    game.onRequest('completeObjective', () => game.newRound())
    flow.start()
    await boot()
    join(700, '0xAda')
    await pump(12)
    join(701, '0xBea')
    await pump(40)
    expect(flowFact(game)).toEqual({ phase: 'round', round: 1, endsAtMs: 0, present: 2 })
    asClient(() => flow.update(1))
    expect(host.textShape.get(4).text).toBe('ROUND 1')

    host.deliver('game.rpc.req', { id: 'objective-1', method: 'completeObjective', body: JSON.stringify(JSON.stringify({})) }, { from: '0xAda' })
    await settle()
    await pump(12)
    expect(flowFact(game)).toEqual({ phase: 'round', round: 2, endsAtMs: 0, present: 2 })
  })

  it('paints the phase on its own sign, and a second copy paints without driving', async () => {
    const { flow, game } = await place(300, 1, 10, 1)
    flow.start()
    const module = await vi.importActual<GameFlowModule>('../prefabs/game-flow/scripts/game-flow')
    const second = new module.GameFlow('custom/game_flow/scripts', 5, 300, 1, 10, 1, 'enough players')
    second.start()
    await boot()
    join(700, '0xAda')
    await pump(12)

    // painting is the client's half of this piece, and both copies do it
    asClient(() => {
      flow.update(1)
      second.update(1)
    })
    expect(String(host.textShape.get(4).text)).toContain('ROUND 1')
    expect(String(host.textShape.get(5).text)).toContain('ROUND 1')
    // one machine, one fact: the second copy never bumped the round
    expect(flowFact(game).round).toBe(1)
  })
})

describe('Health & Respawn', () => {
  async function place(
    respawnAt = 0,
    maxHealth = 100,
    dieBelowHeight = 0
  ): Promise<{ rig: Script; damage: HealthModule['damage']; healthOf: HealthModule['healthOf'] }> {
    // the caller sets the role first; place() only builds what that role starts
    const rig = await vi.importActual<{ HealthRespawn: HealthModule['HealthRespawn'] }>(
      '../prefabs/health-respawn/scripts/health-respawn'
    )
    // the helpers live beside the class: a prefab script exports exactly one
    const api = await vi.importActual<HealthModule>('../prefabs/health-respawn/scripts/health')
    return {
      rig: new rig.HealthRespawn('custom/health_respawn/scripts', 4, respawnAt, maxHealth, dieBelowHeight),
      damage: api.damage,
      healthOf: api.healthOf
    }
  }

  it('gives every arriving player full health and forgets them when they leave', async () => {
    host.setServer(true)
    const game = await sharedGame()
    const { rig } = await place(0, 80)
    rig.start()
    await boot()

    join(700, '0xAda')
    await pump(3)
    expect(game.state.health).toEqual({ '0xada': 80 })

    host.identity.values.delete(700)
    await pump(3)
    expect(game.state.health).toEqual({})
  })

  it('gives a player back in the same round the hit points they left with', async () => {
    host.setServer(true)
    const game = await sharedGame()
    const { rig, damage } = await place(0, 80)
    rig.start()
    game.onRequest('hurt', (_data, player) => damage(player, 50))
    await boot()
    join(700, '0xAda')
    await pump(3)
    host.deliver('game.rpc.req', { id: 'hurt-1', method: 'hurt', body: '' }, { from: '0xAda' })
    await pump(1)
    host.identity.values.delete(700)
    await pump(3)
    join(700, '0xAda')
    await pump(3)
    expect(game.state.health).toEqual({ '0xada': 30 })
    host.identity.values.delete(700)
    await pump(3)
    game.newRound()
    join(700, '0xAda')
    await pump(3)
    expect(game.state.health).toEqual({ '0xada': 80 })
  })

  it('respawns a player at zero health: whispered home, refilled', async () => {
    host.setServer(true)
    const game = await sharedGame()
    host.transform.create(50, { position: { x: 8, y: 1, z: 8 } })
    const { rig, damage, healthOf } = await place(50, 100)
    // damage() is server code, so a test reaches it the way a scene's own handler
    // would — from inside a handler the server runs.
    game.onRequest('hurt', (data, player) => damage(player, (data as { amount: number }).amount))
    rig.start()
    await boot()
    join(700, '0xAda')
    await pump(3)

    host.deliver(
      'game.rpc.req',
      { id: 'hurt-1', method: 'hurt', body: JSON.stringify(JSON.stringify({ amount: 100 })) },
      { from: '0xAda' }
    )
    await settle()
    expect(healthOf('0xada')).toBe(0)

    host.sent.length = 0
    await pump(4)
    const broadcast = host.sent.find((message) => message.name === 'game.broadcast')
    expect(broadcast?.opts).toEqual({ to: ['0xada'] })
    expect(broadcast?.value).toMatchObject({ name: 'respawn' })
    expect((game.state.health as Record<string, number>)['0xada']).toBe(100)
  })

  it('caps healing, delays forced death and protects the next life from damage', async () => {
    host.setServer(true)
    await sharedGame()
    const { HealthRespawn } = await vi.importActual<Pick<HealthModule, 'HealthRespawn'>>('../prefabs/health-respawn/scripts/health-respawn')
    const api = await vi.importActual<HealthModule>('../prefabs/health-respawn/scripts/health')
    new HealthRespawn('custom/health_respawn/scripts', 4, 50, 80, 0, 2, 1).start()
    await boot()
    join(700, '0xAda')
    await pump(3)
    api.damage('0xada', 30)
    expect(api.healthOf('0xada')).toBe(50)
    api.heal('0xada', 1000)
    expect(api.healthOf('0xada')).toBe(80)
    api.kill('0xada')
    api.heal('0xada', 1000)
    expect(api.healthOf('0xada')).toBe(0)
    await pump(2)
    expect(api.lifeOf('0xada')).toMatchObject({ dead: true, deaths: 1 })
    await pump(8)
    expect(api.lifeOf('0xada')).toMatchObject({ dead: false, deaths: 1, life: 2 })
    api.damage('0xada', 80)
    expect(api.healthOf('0xada')).toBe(80)
    api.kill('0xada')
    expect(api.healthOf('0xada')).toBe(0)
  })

  // The death plane is the tower's whole failure mode, and 0 is its off switch.
  it('kills a player who falls past the death plane, and leaves them full above it', async () => {
    host.setServer(true)
    const game = await sharedGame()
    const { rig } = await place(0, 100, 7)
    rig.start()
    await boot()
    join(700, '0xAda')
    await pump(3)
    host.transform.create(700, { position: { x: 0, y: 2, z: 0 } })

    host.sent.length = 0
    await pump(4)
    const broadcast = host.sent.find((message) => message.name === 'game.broadcast')
    expect(broadcast?.value).toMatchObject({ name: 'respawn' })
    // respawning is a refill, never a demotion
    expect((game.state.health as Record<string, number>)['0xada']).toBe(100)
  })

  it('leaves everyone alone when the death plane is off', async () => {
    host.setServer(true)
    await sharedGame()
    const { rig } = await place(0, 100, 0)
    rig.start()
    await boot()
    join(700, '0xAda')
    await pump(3)
    host.transform.create(700, { position: { x: 0, y: -50, z: 0 } })

    host.sent.length = 0
    await pump(4)
    expect(host.sent.filter((message) => message.name === 'game.broadcast')).toEqual([])
  })

  it('moves this player home when the server says so, and only then', async () => {
    host.transform.create(50, { position: { x: 8, y: 1, z: 8 } })
    const { rig } = await place(50)
    rig.start()
    host.tick() // fork as a client

    host.deliver('game.broadcast', { name: 'respawn', body: '{}', to: '0xada' })
    expect(host.moved).toEqual([{ newRelativePosition: { x: 8, y: 1, z: 8 } }])
  })

  it('returns a player to their checkpoint instead of the shared start marker', async () => {
    host.transform.create(50, { position: { x: 8, y: 1, z: 8 } })
    const { rig } = await place(50)
    rig.start()
    host.tick()
    host.deliver('game.broadcast', {
      name: 'respawn', body: JSON.stringify({ position: { x: 12, y: 4, z: 9 } }), to: '0xada'
    })
    expect(host.moved).toEqual([{ newRelativePosition: { x: 12, y: 4, z: 9 } }])
  })

  it('keeps separate checkpoint destinations and clears a leaving player', async () => {
    host.setServer(true)
    const game = await sharedGame()
    const destinations = await vi.importActual<{
      setRespawnPoint(player: string, position: { x: number; y: number; z: number }): void
      respawnPlayer(player: string): void
    }>('../runtime-modules/respawn')
    const { rig } = await place(50)
    rig.start()
    await boot()
    join(700, '0xAda')
    join(701, '0xBob')
    await pump(3)
    destinations.setRespawnPoint('0xada', { x: 4, y: 5, z: 6 })
    destinations.setRespawnPoint('0xbob', { x: 7, y: 8, z: 9 })
    destinations.respawnPlayer('0xada')
    const message = host.sent.filter((entry) => entry.name === 'game.broadcast').at(-1)
    expect(message?.opts).toEqual({ to: ['0xada'] })
    expect(message?.value).toMatchObject({ name: 'respawn', body: JSON.stringify({ position: { x: 4, y: 5, z: 6 } }) })
    host.identity.values.delete(700)
    await pump(3)
    expect(game.state.respawnPoints).toEqual({ '0xbob': { x: 7, y: 8, z: 9 } })
  })

  it('says what to do instead of teleporting nowhere when no point is picked', async () => {
    const said: string[] = []
    const original = console.log
    console.log = (message: string) => void said.push(message)
    try {
      const { rig } = await place(0)
      rig.start()
      host.tick()
      host.deliver('game.broadcast', { name: 'respawn', body: '{}', to: '0xada' })
    } finally {
      console.log = original
    }
    expect(host.moved).toEqual([])
    expect(said.some((line) => line.includes("won't respawn anywhere until you pick a respawn point"))).toBe(true)
  })
})

describe('Run Progress', () => {
  it.each(['none', 'before', 'after'])('moves once across two courses with health mounted %s', async (order) => {
    const { ensureCourseRespawn } = await vi.importActual<Pick<RespawnModule, 'ensureCourseRespawn'>>('../runtime-modules/respawn')
    const { HealthRespawn } = await vi.importActual<Pick<HealthModule, 'HealthRespawn'>>('../prefabs/health-respawn/scripts/health-respawn')
    const health = new HealthRespawn('custom/health_respawn/scripts', 4, 50)
    const fallback = vi.fn()
    if (order === 'before') health.start()
    ensureCourseRespawn(fallback)
    ensureCourseRespawn(fallback)
    if (order === 'after') health.start()
    host.tick()
    const position = { x: 32, y: 0, z: 13 }
    const body = JSON.stringify({ position })
    host.deliver('game.broadcast', { name: 'respawn', body, to: '0xbob' })
    expect(fallback).not.toHaveBeenCalled()
    expect(host.moved).toHaveLength(0)
    host.deliver('game.broadcast', { name: 'respawn', body, to: '0xada' })
    expect(fallback.mock.calls).toEqual(order === 'none' ? [[position]] : [])
    expect(host.moved).toEqual(order === 'none' ? [] : [{ newRelativePosition: position }])
  })

  it('publishes saved best times again when a course starts on a fresh server', async () => {
    host.setServer(true)
    host.storage.world.set('serverState:game.saved', { 'run:race:leaderboard': [{ player: '0xada', score: 12.5 }] })
    const game = await sharedGame()
    const { createRun } = await vi.importActual<RunsModule>('../runtime-modules/runs')
    createRun({ id: 'race', startArea: 'Start', finishArea: 'Finish', startPosition: { x: 2, y: 0, z: 4 }, checkpoints: [], collectibles: [] })
    await boot()
    expect(game.state['run:race:leaderboard']).toEqual([{ player: '0xada', score: 12.5 }])
  })

  it.each([true, false])('resets the course destination when health starts first: %s', async (healthFirst) => {
    host.setServer(true)
    const game = await sharedGame()
    const { HealthRespawn } = await vi.importActual<Pick<HealthModule, 'HealthRespawn'>>('../prefabs/health-respawn/scripts/health-respawn')
    const { createRun } = await vi.importActual<RunsModule>('../runtime-modules/runs')
    const { setRespawnPoint } = await vi.importActual<RespawnModule>('../runtime-modules/respawn')
    const health = new HealthRespawn('custom/health_respawn/scripts', 4, 50)
    if (healthFirst) health.start()
    createRun({ id: 'race', startArea: 'Start', finishArea: 'Finish', startPosition: { x: 2, y: 3, z: 4 }, checkpoints: [], collectibles: [] })
    if (!healthFirst) health.start()
    await boot()
    join(700, '0xAda')
    await pump(3)
    setRespawnPoint('0xada', { x: 10, y: 9, z: 8 })
    game.newRound()
    await settle()
    expect(game.state.respawnPoints).toEqual({ '0xada': { x: 2, y: 3, z: 4 } })
    expect(game.state.health).toEqual({ '0xada': 100 })
  })

  it('validates area claims, keeps players independent and deduplicates restart attempts', async () => {
    host.setServer(true)
    const game = await sharedGame()
    const runs = await vi.importActual<{
      createRun(config: {
        id: string; startArea: string; finishArea: string; startPosition: { x: number; y: number; z: number }
        checkpoints: Array<{ area: string; position: { x: number; y: number; z: number } }>; collectibles: string[]
      }): void
      runOf(id: string, player: string): { phase: string; checkpoint: number; collected: string[]; bestMs: number | null; attempt: number }
    }>('../runtime-modules/runs')
    const names = host.engine.getComponentOrNull('core-schema::Name') ?? host.engine.defineComponent('core-schema::Name')
    const areas = ['Start', 'Checkpoint', 'Orb', 'Finish']
    for (const [index, name] of areas.entries()) {
      names.create(810 + index, { value: name })
      host.triggerArea.create(810 + index, { mesh: 0 })
      host.transform.create(810 + index, {
        position: { x: 4 + index * 5, y: 1, z: 4 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 2, y: 3, z: 2 }
      })
    }
    runs.createRun({
      id: 'race', startArea: 'Start', finishArea: 'Finish', startPosition: { x: 2, y: 0, z: 4 },
      checkpoints: [{ area: 'Checkpoint', position: { x: 8, y: 0, z: 4 } }], collectibles: ['Orb']
    })
    await boot()
    join(700, '0xAda')
    join(701, '0xBob')
    host.transform.create(700, { position: { x: 30, y: 0, z: 30 } })
    host.transform.create(701, { position: { x: 30, y: 0, z: 30 } })
    await pump(3)
    let call = 0
    const claim = async (index: number, move = true) => {
      if (move) host.transform.getMutable(700).position = { x: 4 + index * 5, y: 0, z: 4 }
      host.deliver('game.rpc.req', {
        id: `run-area-${++call}`, method: 'game.zone', body: JSON.stringify(JSON.stringify({ zone: areas[index], kind: 'enter' }))
      }, { from: '0xAda' })
      await settle()
      await pump(2)
    }
    await claim(0, false)
    expect(runs.runOf('race', '0xada').phase).toBe('ready')
    await claim(0)
    await claim(1)
    expect(game.state.respawnPoints).toEqual({ '0xada': { x: 8, y: 0, z: 4 } })
    await claim(3)
    expect(runs.runOf('race', '0xada').phase).toBe('running')
    expect(game.state['run:race:leaderboard']).toEqual([])
    await claim(2)
    await claim(3)
    const finished = runs.runOf('race', '0xada')
    expect(finished.phase).toBe('finished')
    expect(finished.bestMs).toBeGreaterThan(0)
    const board = [{ player: '0xada', score: finished.bestMs! / 1000 }]
    expect(game.state['run:race:leaderboard']).toEqual(board)
    expect(game.saved.get('run:race:leaderboard')).toEqual(board)
    expect(runs.runOf('race', '0xbob')).toMatchObject({ phase: 'ready', checkpoint: 0, collected: [] })
    for (let index = 0; index < 2; index++) {
      host.deliver('game.rpc.req', {
        id: `restart-${index}`, method: 'run:race:restart', body: JSON.stringify(JSON.stringify({ attempt: finished.attempt }))
      }, { from: '0xAda' })
      await settle()
    }
    expect(runs.runOf('race', '0xada')).toMatchObject({ attempt: 2, phase: 'ready', checkpoint: 0, collected: [], bestMs: finished.bestMs })
    expect(game.state.respawnPoints).toEqual({ '0xada': { x: 2, y: 0, z: 4 } })
    expect(game.state['run:race:leaderboard']).toEqual(board)
  })
})

interface CarryModule {
  heldBy(player: string): { item: string; kind: string } | null
  stationItem(station: string): { item: string; kind: string } | null
  onCarry(fn: (event: { type: string; kind: string; station?: string; player?: string }) => void): () => void
  takeFromStation(station: string): string | null
}

interface PickupModule {
  PickupItem: new (src: string, entity: number, kind?: string, supply?: 'one item' | 'endless' | 'look only') => Script
}

interface StationModule {
  WorkStation: new (src: string, entity: number, mode?: 'counter' | 'hold to work' | 'timed', turns?: string, seconds?: number) => Script
}

describe('Pickup Item and Work Station', () => {
  let call = 0

  function placeAt(entity: number, name: string, x: number): void {
    const names = host.engine.getComponentOrNull('core-schema::Name') ?? host.engine.defineComponent('core-schema::Name')
    names.create(entity, { value: name })
    host.transform.create(entity, { position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 } })
  }

  // The reply body is the handler's return, JSON-encoded once by the game module
  // and once more by the rpc envelope.
  async function act(from: string, action: Record<string, unknown>): Promise<{ ok: boolean; message?: string; kind?: string }> {
    const id = `carry-${++call}`
    host.deliver('game.rpc.req', { id, method: 'carry.act', body: JSON.stringify(JSON.stringify(action)) }, { from })
    await settle()
    await settle()
    const res = host.sent.find((message) => message.name === 'game.rpc.res' && (message.value as { id: string }).id === id)
    let body: unknown = (res?.value as { body?: unknown } | undefined)?.body
    while (typeof body === 'string') body = JSON.parse(body)
    return body as { ok: boolean; message?: string; kind?: string }
  }

  async function kitchen(): Promise<{ game: GameHandle & { newRound(): { number: number } }; carry: CarryModule }> {
    host.setServer(true)
    const game = await sharedGame()
    const carry = await vi.importActual<CarryModule>('../runtime-modules/carry')
    const { PickupItem } = await vi.importActual<PickupModule>('../prefabs/pickup-item/scripts/pickup-item')
    const { WorkStation } = await vi.importActual<StationModule>('../prefabs/work-station/scripts/work-station')
    placeAt(820, 'Tomato Crate', 1)
    placeAt(821, 'Ball', 1.5)
    placeAt(822, 'Chopping Board', 2)
    placeAt(823, 'Far Stove', 40)
    new PickupItem('', 820, 'Tomato', 'endless').start()
    new PickupItem('', 821, 'Ball').start()
    new WorkStation('', 822, 'hold to work', 'Tomato > Chopped Tomato', 1).start()
    new WorkStation('', 823, 'timed', 'Rice > Cooked Rice', 1).start()
    await boot()
    join(700, '0xAda')
    join(701, '0xBob')
    host.transform.create(700, { position: { x: 0, y: 0, z: 0 } })
    host.transform.create(701, { position: { x: 0, y: 0, z: 0 } })
    await pump(3)
    return { game, carry }
  }

  it('lets the server pick one holder, and refuses a full hand, a far station or work with no recipe', async () => {
    const { game, carry } = await kitchen()
    expect(await act('0xAda', { type: 'pick', item: 'tomato crate' })).toEqual({ ok: true })
    expect(carry.heldBy('0xada')).toEqual({ item: 'tomato crate#1', kind: 'Tomato' })
    expect(await act('0xBob', { type: 'pick', item: 'ball' })).toEqual({ ok: true })
    expect(await act('0xAda', { type: 'pick', item: 'ball' })).toEqual({ ok: false, message: 'Your hands are full' })
    expect(await act('0xAda', { type: 'put', station: 'far stove' })).toEqual({ ok: false, message: 'Move closer' })
    expect((game.state.carry as { items: Record<string, { who?: string }> }).items.ball.who).toBe('0xbob')
    expect(await act('0xBob', { type: 'put', station: 'chopping board' })).toEqual({ ok: true })
    // the kind travels beside its line, so each client words both in its player's language
    expect(await act('0xBob', { type: 'work', station: 'chopping board', on: true }))
      .toEqual({ ok: false, message: 'Nothing to do with {item} here', kind: 'Ball' })
  })

  it('turns a held-work item on the server tick and tells every client', async () => {
    const { carry } = await kitchen()
    const heard: string[] = []
    carry.onCarry((event) => heard.push(`${event.type}:${event.kind}:${event.station ?? ''}`))
    await act('0xAda', { type: 'pick', item: 'tomato crate' })
    expect(await act('0xAda', { type: 'put', station: 'chopping board' })).toEqual({ ok: true })
    expect(carry.stationItem('Chopping Board')?.kind).toBe('Tomato')
    host.sent.length = 0
    expect(await act('0xAda', { type: 'work', station: 'chopping board', on: true })).toEqual({ ok: true })
    await pump(6)
    expect(carry.stationItem('Chopping Board')?.kind).toBe('Chopped Tomato')
    expect(heard).toContain('done:Chopped Tomato:Chopping Board')
    const told = host.sent.filter((message) => message.name === 'game.broadcast' && (message.value as { name: string }).name === 'carry.event')
    expect(told.some((message) => String((message.value as { body: string }).body).includes('"type":"done"'))).toBe(true)
    expect(carry.takeFromStation('Chopping Board')).toBe('Chopped Tomato')
    expect(carry.stationItem('Chopping Board')).toBeNull()
  })

  it('throws from the player and leaves the item within their reach, whatever the client sends', async () => {
    const { game } = await kitchen()
    await act('0xBob', { type: 'pick', item: 'ball' })
    expect(await act('0xBob', { type: 'throw', from: { x: 500, y: 0, z: 0 }, to: { x: 500, y: -900, z: 0 } })).toEqual({ ok: true })
    expect((game.state.carry as { items: Record<string, unknown> }).items.ball).toMatchObject({ from: { x: 0, y: 1.2, z: 0 }, pos: { x: 8, y: -3, z: 0 } })
  })

  it.each([[true, { ok: true }], [false, { ok: false, message: 'Move closer' }]])('answers a player whose position never arrives (preview: %s)', async (isPreview, answer) => {
    realm.isPreview = isPreview
    await kitchen()
    host.transform.values.delete(700)
    expect(await act('0xAda', { type: 'pick', item: 'tomato crate' })).toEqual(answer)
  })

  it('gives nothing to a player who left', async () => {
    const { carry } = await kitchen()
    host.identity.values.delete(700)
    await pump(3)
    expect((await act('0xAda', { type: 'pick', item: 'tomato crate' })).ok).toBe(false)
    expect(carry.heldBy('0xada')).toBeNull()
  })

  it('empties every hand when a round starts', async () => {
    const { game, carry } = await kitchen()
    await act('0xBob', { type: 'pick', item: 'ball' })
    expect(carry.heldBy('0xbob')?.kind).toBe('Ball')
    game.newRound()
    await pump(2)
    expect(carry.heldBy('0xbob')).toBeNull()
  })
})

describe('Prop Hunt', () => {
  it('pays and ends a match once when a team leaves, and pays nobody for hiding alone', async () => {
    host.setServer(true)
    const game = await sharedGame()
    const { PropHunt } = await vi.importActual<{ PropHunt: new (src: string, entity: number) => Script }>('../prefabs/prop-hunt/scripts/prop-hunt')
    const { onRoundEnd } = await vi.importActual<{ onRoundEnd(fn: (text: string) => boolean): void }>('../runtime-modules/roundEnd')
    const ended: string[] = []
    onRoundEnd((text) => ended.push(text) > 0)
    armSeed(game)
    new PropHunt('custom/prop_hunt/scripts/prop-hunt.ts', 4).start()
    await boot()
    join(700, '0xAda')
    join(701, '0xBob')
    await pump(2)
    await seed({ flow: { phase: 'round' } })
    game.newRound()
    await pump(1)
    const { hunters } = game.state.propHunt as { hunters: string[] }
    const [quitter, stays] = hunters[0] === '0xada' ? [700, '0xbob'] : [701, '0xada']
    host.identity.values.delete(quitter)
    await pump(4)
    expect(game.saved.get('propHunt.wins')).toEqual({ [stays]: 1 })
    expect(ended).toHaveLength(1)

    game.newRound()
    await pump(300, 1)
    expect((game.state.propHunt as { winner: string }).winner).toBe('hiders')
    expect(game.saved.get('propHunt.wins')).toEqual({ [stays]: 1 })
  })

  it('refuses a hit after the hunt ran out or from a hunter the server cannot see', async () => {
    const { newMatch, refuseHit } = await vi.importActual<HuntModule>('../prefabs/prop-hunt/scripts/pure/hunt')
    const fact = { ...newMatch('r', ['a', 'b'], ['Chair'], { hideMs: 0, huntMs: 1000, hits: 3 }, 0, () => 0), hunters: ['a'], hiders: ['b'], health: { b: 3 } }
    const at = { x: 0, y: 0, z: 0 }
    const hit = { fact, shooter: 'a', target: 'b', nowMs: 999, shooterAt: at, targetAt: at, lastHitMs: 0 }
    expect(refuseHit(hit)).toBeNull()
    expect(refuseHit({ ...hit, nowMs: 1000 })).toBe('not hunting')
    expect(refuseHit({ ...hit, shooterAt: null })).toBe('out of range')
  })
})

describe('Leaderboard', () => {
  it('shows course best times without a custom board writer and sorts fastest first', async () => {
    await sharedGame()
    host.transform.create(5, { parent: 4 })
    host.textShape.create(5, { text: '' })
    const module = await vi.importActual<LeaderboardModule>('../prefabs/leaderboard/scripts/leaderboard')
    const board = new module.Leaderboard('', 4, 'Course Times', 'unused', 'desc', 8, 'Run best times', 'race')
    board.start()
    expect(String(host.textShape.get(5).text)).toContain('No times yet — be the first!')
    await arrive('run:race:leaderboard', [{ player: 'bo', score: 30 }, { player: 'ana', score: 12.5 }])
    expect(String(host.textShape.get(5).text)).toContain('1. ana   0:12')
    expect(String(host.textShape.get(5).text)).toContain('2. bo   0:30')
  })

  async function place(boardKey = 'leaderboard', sort: 'desc' | 'asc' = 'desc'): Promise<Script> {
    const module = await vi.importActual<LeaderboardModule>('../prefabs/leaderboard/scripts/leaderboard')
    return new module.Leaderboard('custom/leaderboard/scripts', 4, 'Best Times', boardKey, sort, 8)
  }

  // A board is a client's job, so these run as one and the rows arrive the way
  // they really do: as SharedFact entities off the wire.
  async function arrive(key: string, rows: unknown): Promise<void> {
    const fact = host.components.get('runtime::SharedFact')
    fact?.createOrReplace(800, { key, json: JSON.stringify(rows), rev: 1 })
    await pump(2)
  }

  it('paints its empty state until the server writes the key, then the places', async () => {
    await sharedGame()
    host.transform.create(5, { parent: 4 })
    host.textShape.create(5, { text: '' })
    const board = await place('bestTimes', 'asc')
    board.start()
    expect(String(host.textShape.get(5).text)).toContain('No times yet — be the first!')

    await arrive('bestTimes', [{ p: 'bo', time: 95 }, { p: 'ana', time: 12 }])

    const painted = String(host.textShape.get(5).text)
    expect(painted).toContain('BEST TIMES')
    expect(painted).toContain('1. ana   0:12')
    expect(painted).toContain('2. bo   1:35')
  })

  it('ignores every key but its own', async () => {
    await sharedGame()
    host.transform.create(5, { parent: 4 })
    host.textShape.create(5, { text: '' })
    const board = await place('points')
    board.start()

    await arrive('leaderboard', [{ p: 'ana', score: 3 }])
    expect(String(host.textShape.get(5).text)).toContain('No scores yet — be the first!')
  })

  it('paints the title on the Board Title child and the places below it', async () => {
    await sharedGame()
    host.transform.create(5, { parent: 4 })
    host.textShape.create(5, { text: '' })
    host.transform.create(6, { parent: 4 })
    host.textShape.create(6, { text: '' })
    host.name.create(6, { value: 'Board Title' })
    host.gltf.create(4, { src: 'custom/leaderboard/board.glb' })
    const board = await place('points')
    board.start()
    expect(host.textShape.get(6).text).toBe('BEST TIMES')
    expect(String(host.textShape.get(5).text)).not.toContain('BEST TIMES')
    expect(String(host.textShape.get(5).text)).toContain('No scores yet — be the first!')

    await arrive('points', [{ p: 'ana', score: 3 }, { p: 'bo', score: 9 }])
    expect(String(host.textShape.get(5).text).trim()).toBe('')
    expect(host.textShape.get(6).text).toBe('BEST TIMES')
    // each place is a card of its own: rank, name and score are separate texts
    const texts = [...host.textShape.values.values()].map((shape) => String(shape.text))
    expect(texts).toEqual(expect.arrayContaining(['1', 'bo', '9', '2', 'ana', '3']))
    const avatars = [...host.material.values.values()].filter((m) => typeof m.texture === 'object' && m.texture !== null && 'avatar' in m.texture)
    expect(avatars.map((m) => (m.texture as { avatar: { userId: string } }).avatar.userId)).toEqual(['bo', 'ana'])
    // the model's parts take the theme's colours by node name; the gold star is left as shipped
    const modifiers = host.nodeModifiers.get(4).modifiers as Array<{ path: string }>
    expect(modifiers.map((m) => m.path)).toEqual(['panel', 'frame', 'header', 'medallion', 'legs'])
  })
})

interface EnemiesModule {
  Enemies: new (
    src: string,
    entity: number,
    enemy?: string,
    everySeconds?: number,
    atMostAtOnce?: number,
    speed?: number,
    hitsToDefeat?: number,
    touchDamage?: number,
    spreadMeters?: number,
    active?: 'always' | 'during a round'
  ) => Script
}

interface EnemiesRuntime {
  enemyTargets(): number[]
  enemyOf(entity: number): { group: string; id: number } | null
  enemiesAlive(group?: string): number
  onEnemyDefeated(fn: (event: { group: string; id: number; by: string }) => void): () => void
}

describe('Enemies', () => {
  let call = 0

  function spot(entity: number, name: string, x: number, z: number): void {
    const names = host.engine.getComponentOrNull('core-schema::Name') ?? host.engine.defineComponent('core-schema::Name')
    names.create(entity, { value: name })
    host.transform.create(entity, { position: { x, y: 0, z }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 } })
  }

  async function hit(from: string, body: Record<string, unknown>): Promise<{ ok: boolean; defeated: boolean }> {
    const id = `hit-${++call}`
    host.deliver('game.rpc.req', { id, method: 'enemies.hit', body: JSON.stringify(JSON.stringify(body)) }, { from })
    await settle()
    await settle()
    const res = host.sent.find((message) => message.name === 'game.rpc.res' && (message.value as { id: string }).id === id)
    let reply: unknown = (res?.value as { body?: unknown } | undefined)?.body
    while (typeof reply === 'string') reply = JSON.parse(reply)
    return reply as { ok: boolean; defeated: boolean }
  }

  function rows(game: GameHandle, group: string): number[][] {
    return ((game.state.enemies as Record<string, { rows: number[][] }> | undefined)?.[group]?.rows) ?? []
  }

  async function arena(touchDamage = 0, hitsToDefeat = 2): Promise<{ game: GameHandle; enemies: EnemiesRuntime }> {
    host.setServer(true)
    const game = await sharedGame()
    const enemies = await vi.importActual<EnemiesRuntime>('../runtime-modules/enemies')
    const { Enemies } = await vi.importActual<EnemiesModule>('../prefabs/enemies/scripts/enemies')
    spot(830, 'Crypt', 0, 0)
    new Enemies('', 830, 'zombie-prefab', 1, 3, 2, hitsToDefeat, touchDamage, 0, 'always').start()
    await boot()
    join(700, '0xAda')
    host.transform.create(700, { position: { x: 10, y: 0, z: 0 } })
    await pump(3)
    return { game, enemies }
  }

  it('makes enemies appear only while a player is in the scene, and walks them at the nearest one', async () => {
    const { game, enemies } = await arena()
    await pump(8)
    expect(enemies.enemiesAlive('Crypt')).toBeGreaterThan(0)
    expect([...enemies.enemyTargets()]).toEqual([])
    const first = rows(game, 'Crypt')[0]
    // [id, fromX, fromZ, toX, toZ, startMs, legMs, hp]: heading east, towards the player at x = 10
    expect(first[3]).toBeGreaterThan(first[1])
    expect(first[7]).toBe(2)
    await pump(40)
    // they gather round the player, spaced out, without walking through them
    for (const row of rows(game, 'Crypt')) {
      const gap = Math.hypot(row[3] - 10, row[4])
      expect(gap).toBeGreaterThan(0.5)
      expect(gap).toBeLessThan(2.5)
    }
    expect(rows(game, 'Crypt').length).toBeLessThanOrEqual(3)

    host.identity.values.delete(700)
    await pump(4)
    expect(enemies.enemiesAlive()).toBe(0)
  })

  it('lists the current client clone roots used to identify hits', async () => {
    await sharedGame()
    const enemies = await vi.importActual<EnemiesRuntime>('../runtime-modules/enemies')
    const { Enemies } = await vi.importActual<EnemiesModule>('../prefabs/enemies/scripts/enemies')
    const { registerSpawnables } = await vi.importActual<{ registerSpawnables(snapshots: unknown[]): void }>('../runtime-modules/spawner')
    const prefab = 'creature'
    registerSpawnables([{ prefab, alias: 'Creature', max: 5, instancing: 'onDemand', entities: [
      { localId: 0, parent: null, components: [] }, { localId: 1, parent: 0, components: [] }
    ], scripts: [] }])
    spot(830, 'Crypt', 0, 0)
    new Enemies('', 830, prefab).start()
    expect([...enemies.enemyTargets()]).toEqual([])

    const facts = host.components.get('runtime::SharedFact')
    const row = (id: number) => [id, 0, 0, 0, 0, 0, 500, 1]
    const publish = async (ids: number[], rev: number) => {
      facts?.createOrReplace(800, { key: 'enemies', json: JSON.stringify({ Crypt: { y: 0, rows: ids.map(row) } }), rev })
      await pump(2)
    }
    await publish([1, 2], 1)
    const roots = [...enemies.enemyTargets()]
    expect(roots.map(entity => enemies.enemyOf(entity))).toEqual([{ group: 'Crypt', id: 1 }, { group: 'Crypt', id: 2 }])
    const child = [...host.transform.values].find(([, transform]) => transform.parent === roots[0])
    expect(child).toBeDefined()
    if (!child) throw new Error('Missing child on the first enemy clone')
    expect(enemies.enemyOf(child[0])).toEqual({ group: 'Crypt', id: 1 })
    await publish([2], 2)
    expect([...enemies.enemyTargets()]).toEqual([roots[1]])
    expect(enemies.enemyOf(roots[0])).toBeNull()
  })

  it('takes hits the server believes, and tells everyone who defeated it', async () => {
    const { game, enemies } = await arena(0, 2)
    await pump(6)
    const heard: string[] = []
    enemies.onEnemyDefeated((event) => heard.push(`${event.group}:${event.id}:${event.by}`))
    const id = rows(game, 'Crypt')[0][0]
    expect(await hit('0xAda', { group: 'Crypt', id: 999 })).toEqual({ ok: false, defeated: false })
    expect(await hit('0xAda', { group: 'Crypt', id })).toEqual({ ok: true, defeated: false })
    clockOffsetMs += 100
    host.sent.length = 0
    expect(await hit('0xAda', { group: 'Crypt', id })).toEqual({ ok: true, defeated: true })
    expect(rows(game, 'Crypt').some((row) => row[0] === id)).toBe(false)
    expect(heard).toEqual([`Crypt:${id}:0xada`])
    const told = host.sent.find((message) => message.name === 'game.broadcast' && (message.value as { name: string }).name === 'enemies.defeated')
    expect(told).toBeDefined()
  })

  it('hurts a player it reaches through Health & Respawn', async () => {
    host.setServer(true)
    const { HealthRespawn } = await vi.importActual<Pick<HealthModule, 'HealthRespawn'>>('../prefabs/health-respawn/scripts/health-respawn')
    const health = await vi.importActual<HealthModule>('../prefabs/health-respawn/scripts/health')
    new HealthRespawn('custom/health_respawn/scripts', 4, 0, 100).start()
    await arena(15)
    expect(health.healthOf('0xada')).toBe(100)
    await pump(60)
    expect(health.healthOf('0xada')).toBeLessThan(100)
  })
})
