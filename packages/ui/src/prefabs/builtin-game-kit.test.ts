// Guards the kit prefabs built on the `game` module: Game Flow, Health &
// Respawn, Announcer, the rewritten Leaderboard and the Blaster. builtin.test.ts runs the
// generic folder sweeps and builtin-kit.test.ts owns the shelved pre-game family
// (Round Loop, Wave Director, Level Slots, Player Rig) plus the shared kit facts;
// what lives here is each piece's own contract — the params the guide and the
// assistant are written against, the state key one writes and another reads, and
// the pure halves of their decisions.
import { describe, expect, it } from 'vitest'
import { getScriptParams } from '../script/parser'
import { readPrefabFile as read } from './builtin-fixtures'
import {
  ASSET_PATH_TOKEN,
  SCRIPT_COMPONENT,
  isRecord,
  parsePrefabComposite,
  parsePrefabData,
  prefabLayout,
  type PrefabComposite,
  type PrefabData
} from './format'
import { boardRows, clampRows, renderPanel } from '../../../desktop/prefabs/leaderboard/scripts/pure/board'
import {
  advanceFlow,
  asFlowFact,
  configFromSeconds,
  DEFAULT_LABELS,
  flowLabels,
  intermissionState,
  lobbyState,
  panelText,
  podiumLine,
  roundState
} from '../../../desktop/prefabs/game-flow/scripts/pure/flow'
import {
  afterDamage,
  asHealthMap,
  clampMax,
  deadPlayers
} from '../../../desktop/prefabs/health-respawn/scripts/pure/health'
import { clampHold, toastText } from '../../../desktop/prefabs/announcer/scripts/pure/toast'
import { addKill, afterHit, aimDirection, firstHit, isAlive, isHittable, pointFrom, spendShot, type ShotBucket } from '../../../desktop/prefabs/blaster/scripts/pure/blaster'

function data(folder: string): PrefabData {
  return parsePrefabData(read(`${folder}/data.json`), folder, 'fallback')
}

function composite(folder: string): PrefabComposite {
  return parsePrefabComposite(read(`${folder}/composite.json`), folder)
}

function scriptPath(folder: string, localId: string): unknown {
  const script = composite(folder).components.find((component) => component.name === SCRIPT_COMPONENT)
  const json = script?.data[localId]?.json
  const value = isRecord(json) && Array.isArray(json.value) ? json.value : []
  return isRecord(value[0]) ? value[0].path : undefined
}

describe('the game flow', () => {
  const FOLDER = 'game-flow'

  it('is a single entity with no authored Transform — the drop point places it', () => {
    const layout = prefabLayout(composite(FOLDER))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    expect(layout.entities[0].transform).toBeUndefined()
  })

  it('points at the flow script with a layout stub placement fills in', () => {
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/game-flow.ts`)
    const script = composite(FOLDER).components.find((component) => component.name === SCRIPT_COMPONENT)
    const json = script?.data['0']?.json
    const value = isRecord(json) && Array.isArray(json.value) ? json.value : []
    expect(isRecord(value[0]) && value[0].layout).toBe('{"params":{},"actions":[]}')
  })

  // These names are the wire between the inspector, the guide and the assistant's
  // placePrefab request — a rename that only lands in the script is a silent break.
  it('exposes round rules and timer display settings', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/game-flow.ts`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual([
      'roundSeconds',
      'countdownSeconds',
      'intermissionSeconds',
      'minPlayers',
      'endsWhen',
      'boardKey',
      'display',
      'position',
      'gameTitle',
      'lobbyLabel',
      'waitingLabel',
      'playersLabel',
      'startingLabel',
      'roundLabel',
      'roundOverLabel',
      'winnersLabel',
      'noWinnersLabel'
    ])
    expect(params.endsWhen.options).toEqual(['timer', 'script'])
    expect(params.boardKey.value).toBe('leaderboard')
  })

  it('shows a placeholder countdown before the first sync', () => {
    const text = composite(FOLDER).components.find((component) => component.name === 'core::TextShape')
    const json = text?.data['0']?.json
    expect(isRecord(json) && typeof json.text === 'string' && json.text.includes('--:--')).toBe(true)
  })

  // The winners line is the only thing Game Flow tells the clients, and the
  // Announcer is what shows it. One string, two folders.
  it('announces its winners on the name the announcer handles', () => {
    expect(read(`${FOLDER}/scripts/game-flow.ts`)).toContain("const ANNOUNCE = 'announce'")
    expect(read('announcer/scripts/announcer.tsx')).toContain("const ANNOUNCE = 'announce'")
  })

  it('parks the lobby while the scene is short of players, then counts down', () => {
    const config = configFromSeconds(300, 10, 10, 2)
    const parked = advanceFlow(lobbyState(), config, 1, 1000)
    expect(parked.state.endsAtMs).toBe(0)
    expect(parked.action).toBe('none')
    const arming = advanceFlow(parked.state, config, 2, 1000)
    expect(arming.state.endsAtMs).toBe(11_000)
    expect(advanceFlow(arming.state, config, 2, 10_999).action).toBe('none')
    expect(advanceFlow(arming.state, config, 2, 11_000).action).toBe('startRound')
  })

  it('drops a half-counted lobby back to parked when the players leave again', () => {
    const config = configFromSeconds(300, 10, 10, 2)
    const armed = advanceFlow(lobbyState(), config, 2, 1000).state
    expect(advanceFlow(armed, config, 1, 2000).state.endsAtMs).toBe(0)
  })

  it('ends a round on its deadline and never before it', () => {
    const config = configFromSeconds(300, 10, 10, 1)
    const round = roundState(lobbyState(), config, 5000)
    expect(round).toEqual({ phase: 'round', endsAtMs: 305_000, round: 1 })
    expect(advanceFlow(round, config, 1, 304_999).action).toBe('none')
    expect(advanceFlow(round, config, 1, 305_000).action).toBe('endRound')
  })

  // A round the head count cannot end is the whole point: players leaving
  // mid-round must not silently close it.
  it('leaves a running round alone when everyone walks out', () => {
    const config = configFromSeconds(300, 10, 10, 2)
    const round = roundState(lobbyState(), config, 0)
    expect(advanceFlow(round, config, 0, 1000).action).toBe('none')
  })

  it('goes straight into the next round after the winners, or back to the lobby', () => {
    const config = configFromSeconds(300, 10, 10, 2)
    const shown = intermissionState({ phase: 'round', endsAtMs: 0, round: 3 }, config, 1000)
    expect(shown).toEqual({ phase: 'intermission', endsAtMs: 11_000, round: 3 })
    expect(advanceFlow(shown, config, 2, 11_000).action).toBe('startRound')
    const empty = advanceFlow(shown, config, 1, 11_000)
    expect(empty.action).toBe('none')
    expect(empty.state).toEqual({ phase: 'lobby', endsAtMs: 0, round: 3 })
  })

  it('clamps a round length a creator typed nonsense into', () => {
    expect(configFromSeconds(0, -5, Number.NaN, 0)).toEqual({
      roundMs: 1000,
      countdownMs: 1000,
      intermissionMs: 1000,
      minPlayers: 1
    })
  })

  it('refuses a flow fact that is not one', () => {
    expect(asFlowFact({ phase: 'nope' })).toBeNull()
    expect(asFlowFact(null)).toBeNull()
    expect(asFlowFact({ phase: 'round', endsAtMs: 'soon', round: -2, present: 3 })).toEqual({
      phase: 'round',
      endsAtMs: 0,
      round: 0,
      present: 3
    })
  })

  it('reads the winners out of whatever shape the game wrote', () => {
    expect(podiumLine([{ p: '0xabcdef0123456789', time: 12 }, { player: 'bo', seconds: 20 }], 3)).toBe(
      'Round over — 1. 0xabcd…6789  2. bo'
    )
    expect(podiumLine([], 3)).toBe('Round over — nobody scored.')
    expect(podiumLine('not a board', 3)).toBe('Round over — nobody scored.')
  })

  it('paints the phase the game published, and hides a clock a script owns', () => {
    const lobby = { phase: 'lobby' as const, endsAtMs: 0, round: 0, present: 1 }
    expect(panelText(lobby, 0, true, 2)).toBe('LOBBY\n--:--\nWaiting for players 1/2')
    const round = { phase: 'round' as const, endsAtMs: 95_000, round: 2, present: 2 }
    expect(panelText(round, 5000, true, 2)).toBe('ROUND 2\n1:30')
    expect(panelText(round, 5000, false, 2)).toBe('ROUND 2')
    // before the server answers, a player reads the game, not the machinery behind it
    expect(panelText(null, 0, true, 2)).toBe('LOBBY\n--:--\nWaiting for players')
  })

  // The params are what a creator writes in the game's language; the inspector shows the
  // script's own defaults, so they must be the ones the panel falls back to.
  it('paints every line in the labels the creator set, English by default', () => {
    const { params } = getScriptParams(read(`${FOLDER}/scripts/game-flow.ts`))
    expect(params.gameTitle.value).toBe(DEFAULT_LABELS.gameTitle)
    expect(params.lobbyLabel.value).toBe(DEFAULT_LABELS.lobby)
    expect(params.waitingLabel.value).toBe(DEFAULT_LABELS.waiting)
    expect(params.playersLabel.value).toBe(DEFAULT_LABELS.players)
    expect(params.startingLabel.value).toBe(DEFAULT_LABELS.starting)
    expect(params.roundLabel.value).toBe(DEFAULT_LABELS.round)
    expect(params.roundOverLabel.value).toBe(DEFAULT_LABELS.roundOver)
    expect(params.winnersLabel.value).toBe(DEFAULT_LABELS.winners)
    expect(params.noWinnersLabel.value).toBe(DEFAULT_LABELS.noWinners)

    const es = flowLabels({
      gameTitle: 'Mi juego',
      waiting: 'Esperando jugadores',
      players: '{present} de {needed}',
      starting: 'Empieza',
      round: 'RONDA {round}',
      roundOver: 'FIN DE LA RONDA {round}',
      winners: 'Ganadores: {winners}',
      noWinners: 'Nadie sumó puntos.'
    })
    const parked = { phase: 'lobby' as const, endsAtMs: 0, round: 0, present: 1 }
    expect(panelText(null, 0, true, 2, es)).toBe('Mi juego\n--:--\nEsperando jugadores')
    expect(panelText(parked, 0, true, 2, es)).toBe('Mi juego\n--:--\nEsperando jugadores 1 de 2')
    expect(panelText({ ...parked, endsAtMs: 9000 }, 0, true, 2, es)).toBe('Mi juego\n0:09\nEmpieza')
    const round = { phase: 'round' as const, endsAtMs: 95_000, round: 2, present: 2 }
    expect(panelText(round, 5000, true, 2, es)).toBe('RONDA 2\n1:30')
    expect(panelText({ ...round, phase: 'intermission' }, 5000, true, 2, es)).toBe('FIN DE LA RONDA 2\n1:30')
    expect(podiumLine([{ player: 'ana', score: 3 }], 3, es)).toBe('Ganadores: 1. ana')
    expect(podiumLine([], 3, es)).toBe('Nadie sumó puntos.')
  })

  it('falls back to English for a cleared label and keeps a label on one line', () => {
    const labels = flowLabels({ lobby: '  ', round: 'RONDA\n{round}', starting: 42 })
    expect(labels.lobby).toBe(DEFAULT_LABELS.lobby)
    expect(labels.round).toBe('RONDA {round}')
    expect(labels.starting).toBe(DEFAULT_LABELS.starting)
  })
})

describe('the health & respawn', () => {
  const FOLDER = 'health-respawn'

  it('is one invisible entity carrying only its script', () => {
    const layout = prefabLayout(composite(FOLDER))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    expect(composite(FOLDER).components.map((component) => component.name)).toEqual([
      'core-schema::Name',
      SCRIPT_COMPONENT
    ])
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/health-respawn.ts`)
  })

  // `respawnAt` names an entity, so the inspector has to offer the picker rather
  // than a text field — the type annotation is what switches it (parser.ts).
  it('takes its respawn point as an entity pick, not a typed id', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/health-respawn.ts`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual(['respawnAt', 'maxHealth', 'dieBelowHeight', 'respawnDelay', 'protectionSeconds', 'healthBar'])
    expect(params.respawnAt.type).toBe('entity')
    expect(params.dieBelowHeight.value).toBe(0)
  })

  it('declares the permission its respawn needs', () => {
    expect(data(FOLDER).requiredPermissions).toContain('ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE')
  })

  it('never invents a roster row for someone who is not in the game', () => {
    expect(afterDamage({}, '0xa', 10)).toEqual({})
    expect(afterDamage({ '0xa': 30 }, '0xa', 10)).toEqual({ '0xa': 20 })
    expect(afterDamage({ '0xa': 5 }, '0xa', 40)).toEqual({ '0xa': 0 })
    expect(afterDamage({ '0xa': 5 }, '0xa', Number.NaN)).toEqual({ '0xa': 5 })
  })

  it('repairs a health map that came off the wire', () => {
    expect(asHealthMap({ '0xa': 10, '0xb': 'lots', '0xc': -3 })).toEqual({ '0xa': 10, '0xc': 0 })
    expect(asHealthMap([1, 2])).toEqual({})
    expect(clampMax(0)).toBe(1)
    expect(clampMax(Number.NaN)).toBe(100)
  })

  // A death plane of 0 is the off switch: a scene whose ground sits at y 0 would
  // otherwise kill everyone standing on it.
  it('kills on zero health always and on the death plane only when one is set', () => {
    const feet = (player: string): { y: number } | null => (player === '0xa' ? { y: 2 } : { y: 20 })
    expect(deadPlayers({ '0xa': 100, '0xb': 100 }, feet, 7)).toEqual(['0xa'])
    expect(deadPlayers({ '0xa': 100, '0xb': 100 }, feet, 0)).toEqual([])
    expect(deadPlayers({ '0xa': 0, '0xb': 100 }, () => null, 0)).toEqual(['0xa'])
  })
})

describe('the announcer', () => {
  const FOLDER = 'announcer'

  it('is one invisible entity carrying only its script', () => {
    const layout = prefabLayout(composite(FOLDER))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/announcer.tsx`)
  })

  it('exposes presentation and a no-code Trigger Area message', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/announcer.tsx`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual(['holdSeconds', 'fontSize', 'zone', 'message', 'when'])
    expect(params.zone.control).toBe('zone')
    expect(params.when.options).toEqual(['enter', 'exit'])
    expect(params.holdSeconds.value).toBe(4)
  })

  // the shared HUD layout and addUiRenderer are additive, so two UI prefabs in one scene both
  // draw. setUiRenderer is the single-owner call that used to need a claim.
  it('draws alongside the other UI prefabs instead of claiming the renderer', () => {
    expect(read(`${FOLDER}/scripts/announcer.tsx`)).toContain("addHudItem('bottom'")
    expect(read('admin-tools/scripts/admin.tsx')).toContain('ReactEcsRenderer.addUiRenderer(this.entity')
    for (const file of [`${FOLDER}/scripts/announcer.tsx`, 'admin-tools/scripts/admin.tsx']) expect(read(file)).not.toContain('setUiRenderer')
  })

  it('shows a line and nothing that is not one', () => {
    expect(toastText({ text: '  Round   over  ' })).toBe('Round over')
    expect(toastText('plain')).toBe('plain')
    expect(toastText({ text: '' })).toBeNull()
    expect(toastText({ text: 42 })).toBeNull()
    expect(toastText(undefined)).toBeNull()
    expect(toastText({ text: 'x'.repeat(200) })?.length).toBe(140)
  })

  it('clamps a hold a creator typed nonsense into', () => {
    expect(clampHold(Number.NaN)).toBe(4)
    expect(clampHold(0)).toBe(1)
    expect(clampHold(1000)).toBe(60)
  })
})

describe('the leaderboard', () => {
  const FOLDER = 'leaderboard'

  it('anchors its text to the panel model and runs the script on the root', () => {
    const byName = new Map(composite(FOLDER).components.map((component) => [component.name, component.data]))
    expect(Object.keys(byName.get('core::GltfContainer') ?? {})).toEqual(['512'])
    expect(Object.keys(byName.get('core::TextShape') ?? {})).toEqual(['513'])
    expect(Object.keys(byName.get(SCRIPT_COMPONENT) ?? {})).toEqual(['512'])
    const child = (byName.get('core::Transform') ?? {})['513']?.json
    expect(isRecord(child) && child.parent).toBe(512)
  })

  // boardKey is the whole contract with the rest of the kit: Game Flow reads the
  // same default for its winners line.
  it('exposes board sources and themed display settings', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/leaderboard.ts`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual(['title', 'boardKey', 'sort', 'rows', 'source', 'courseId', 'display', 'position'])
    expect(params.sort.options).toEqual(['desc', 'asc'])
    expect(params.boardKey.value).toBe('leaderboard')
    const flow = getScriptParams(read('game-flow/scripts/game-flow.ts')).params
    expect(flow.boardKey.value).toBe(params.boardKey.value)
  })

  // Creators name the fields themselves, so the reader has to take whichever
  // shape the game wrote — and skip a row it cannot read rather than paint it.
  it('reads a board out of whatever shape the game wrote', () => {
    const rows = boardRows(
      [{ player: 'ana', points: 10 }, { p: 'bo', pts: 30 }, { address: 'cy', score: 20 }, { p: 'no' }, null],
      'desc',
      8
    )
    expect(rows).toEqual([
      { rank: 1, player: 'bo', score: 30 },
      { rank: 2, player: 'cy', score: 20 },
      { rank: 3, player: 'ana', score: 10 }
    ])
    expect(boardRows('not a board', 'desc', 8)).toEqual([])
  })

  it('ranks lowest-first on an asc board and cuts to the visible places', () => {
    const entries = [{ p: 'ana', time: 10 }, { p: 'bo', time: 30 }, { p: 'cy', time: 20 }]
    expect(boardRows(entries, 'asc', 2).map((row) => row.player)).toEqual(['ana', 'cy'])
    expect(clampRows(Number.NaN)).toBe(8)
    expect(clampRows(0)).toBe(1)
    expect(clampRows(999)).toBe(25)
  })

  it('paints times as a clock, points as a number, and wallets short', () => {
    const desc = renderPanel('Points', boardRows([{ p: '0xabcdef0123456789', points: 30 }], 'desc', 8), 'desc', 'none')
    expect(desc).toBe('POINTS\n\n1. 0xabcd…6789   30')
    const asc = renderPanel('Best Times', boardRows([{ p: 'ana', time: 95 }], 'asc', 8), 'asc', 'none')
    expect(asc).toBe('BEST TIMES\n\n1. ana   1:35')
  })

  it('paints its empty state, and the panel ships with the same words', () => {
    expect(renderPanel('Leaderboard', [], 'desc', 'No scores yet — be the first!')).toBe(
      'LEADERBOARD\n\nNo scores yet — be the first!'
    )
    const text = composite(FOLDER).components.find((component) => component.name === 'core::TextShape')
    const json = text?.data['513']?.json
    expect(isRecord(json) && String(json.text)).toContain('No scores yet — be the first!')
  })
})

describe('the blaster', () => {
  const FOLDER = 'blaster'
  const eyes = { x: 0, y: 1.6, z: 0 }
  const north = { x: 0, y: 0, z: 1 }

  it('is one invisible entity carrying only its script', () => {
    expect(prefabLayout(composite(FOLDER)).entities.map((entity) => entity.localId)).toEqual(['0'])
    expect(composite(FOLDER).components.map((component) => component.name)).toEqual([
      'core-schema::Name',
      SCRIPT_COMPONENT
    ])
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/blaster.ts`)
  })

  it('exposes damage, fire rate, range and the board it scores on', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/blaster.ts`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual(['damage', 'fireRate', 'range', 'boardKey'])
    expect([params.damage.value, params.fireRate.value, params.range.value]).toEqual([25, 4, 40])
    const board = getScriptParams(read('leaderboard/scripts/leaderboard.ts')).params
    expect(params.boardKey.value).toBe(board.boardKey.value)
  })

  it('hits only the nearest player in front of the shooter', () => {
    const targets = [
      { player: 'far', feet: { x: 0, y: 0, z: 20 } },
      { player: 'near', feet: { x: 0.2, y: 0, z: 8 } },
      { player: 'behind', feet: { x: 0, y: 0, z: -3 } },
      { player: 'aside', feet: { x: 5, y: 0, z: 4 } },
      { player: 'me', feet: { x: 0, y: 0, z: 0 } }
    ]
    expect(firstHit(eyes, north, 40, targets, 'me')).toBe('near')
    expect(firstHit(eyes, north, 40, targets.filter((t) => t.player !== 'near'), 'me')).toBe('far')
    expect(firstHit(eyes, { x: 0, y: 0, z: -1 }, 40, targets.slice(2, 3), 'me')).toBe('behind')
    expect(firstHit(eyes, north, 40, targets.slice(2), 'me')).toBeNull()
  })

  it('misses beyond range', () => {
    const targets = [{ player: 'far', feet: { x: 0, y: 0, z: 20 } }]
    expect(firstHit(eyes, north, 40, targets, 'me')).toBe('far')
    expect(firstHit(eyes, north, 15, targets, 'me')).toBeNull()
  })

  // Replays arrival times through the shooter's bucket; true for each shot taken.
  const fire = (times: number[], rate: number): boolean[] => {
    let bucket: ShotBucket | undefined
    return times.map((now) => {
      const next = spendShot(bucket, now, rate)
      if (next !== null) bucket = next
      return next !== null
    })
  }

  it('refuses a shot sooner than the fire rate allows', () => {
    expect(fire([1000, 1100], 4)).toEqual([true, false])
    expect(fire([1000, 1250, 1500], 4)).toEqual([true, true, true])
    expect(fire([1000, 1400], 1)).toEqual([true, false])
  })

  // The client fires on the beat; the wire does not deliver on it.
  it('takes an on-time shot that arrives early after a late one', () => {
    expect(fire([0, 310, 500, 750, 1000], 4)).toEqual([true, true, true, true, true])
  })

  it('holds a client that fires too fast to fireRate over time', () => {
    const times = Array.from({ length: 40 }, (_, i) => i * 50)
    const taken = fire(times, 4).filter(Boolean).length
    expect(taken).toBeLessThanOrEqual(Math.floor((times[times.length - 1] / 1000) * 4) + 2)
    expect(taken).toBeGreaterThanOrEqual(7)
  })

  // A shot past a body that cannot be hurt reaches the living player behind it.
  it('lets dead and just-respawned players neither stop a shot nor fire one', () => {
    const health = { me: 100, dead: 0, fresh: 100, live: 100 }
    const lives = { dead: { dead: true, protectedUntil: 0 }, fresh: { dead: false, protectedUntil: 500 } }
    expect(isHittable(health, lives, 'dead', 400)).toBe(false)
    expect(isHittable(health, lives, 'fresh', 400)).toBe(false)
    expect(isHittable(health, lives, 'fresh', 600)).toBe(true)
    expect(isAlive(health, lives, 'fresh')).toBe(true)
    expect(isAlive(health, { me: { dead: true, protectedUntil: 0 } }, 'me')).toBe(false)
    expect(isAlive(health, lives, 'stranger')).toBe(false)
  })

  // The reticle is the camera's: from behind the avatar, from above or below
  // the target, the shot must still leave the eyes toward what the reticle covers.
  const towards = (from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) =>
    ({ x: to.x - from.x, y: to.y - from.y, z: to.z - from.z })

  it('aims from the eyes at what the centre of the screen covers', () => {
    const target = { player: 'them', feet: { x: 0, y: 0, z: 8 } }
    const camera = { x: 0, y: 3, z: -4 }
    const behind = aimDirection(camera, towards(camera, { x: 0, y: 1, z: 8 }), eyes, [target.feet], 40)
    expect(firstHit(eyes, behind ?? north, 40, [target], 'me')).toBe('them')
    const top = { x: 0, y: 20, z: 0 }
    const above = aimDirection(top, towards(top, { x: 0, y: 1, z: 8 }), eyes, [target.feet], 40)
    expect(firstHit(eyes, above ?? north, 40, [target], 'me')).toBe('them')
  })

  it('hits a player below a ledge and one standing higher up', () => {
    const ledgeEyes = { x: 0, y: 11.6, z: 0 }
    const below = { player: 'below', feet: { x: 0, y: 0, z: 20 } }
    const camera = { x: 0, y: 13, z: -4 }
    const down = aimDirection(camera, towards(camera, { x: 0, y: 1, z: 20 }), ledgeEyes, [below.feet], 40)
    expect(firstHit(ledgeEyes, down ?? north, 40, [below], 'me')).toBe('below')
    const raised = { player: 'raised', feet: { x: 0, y: 3, z: 6 } }
    const low = { x: 0, y: 3, z: -4 }
    const up = aimDirection(low, towards(low, { x: 0, y: 4, z: 6 }), eyes, [raised.feet], 40)
    expect(firstHit(eyes, up ?? north, 40, [raised], 'me')).toBe('raised')
  })

  it('never aims backwards or at a player between the camera and the shooter', () => {
    const camera = { x: 0, y: 3, z: -4 }
    const steep = aimDirection(camera, { x: 0, y: -1, z: 0.2 }, eyes, [], 40)
    expect(steep?.z).toBeGreaterThan(0)
    const between = { x: 0, y: 0, z: -2 }
    const target = { player: 'them', feet: { x: 0, y: 0, z: 8 } }
    const aim = aimDirection(camera, towards(camera, { x: 0, y: 1, z: 8 }), eyes, [between, target.feet], 40)
    expect(firstHit(eyes, aim ?? north, 40, [target], 'me')).toBe('them')
  })

  // Health & Respawn's damage() is not imported (a scene without it must build),
  // so the Blaster's afterHit repeats its rules. The source is pinned: an edit to
  // damage() fails here until afterHit is brought in line and this copy updated.
  it('still mirrors the damage() it was written against', () => {
    const source = read('health-respawn/scripts/health.ts')
    const start = source.indexOf('export function damage(')
    expect(source.slice(start, source.indexOf('\n}\n', start) + 2)).toBe([
      'export function damage(player: Player, amount: number): void {',
      '  const life = lifeOf(player)',
      '  if (life?.dead || (life !== null && game.now() < life.protectedUntil)) return',
      '  game.setState({ [HEALTH_KEY]: afterDamage(asHealthMap(game.state[HEALTH_KEY]), player, amount) })',
      '}'
    ].join('\n'))
  })

  it('hurts exactly as Health & Respawn damage() does, and says when the hit kills', () => {
    const health = { a: 100, b: 20, c: 0 }
    for (const victim of ['a', 'b']) {
      expect(afterHit(health, {}, victim, 25, 0)?.health).toEqual(afterDamage(asHealthMap(health), victim, 25))
    }
    expect(afterHit({ a: 100 }, {}, 'a', 25, 0)).toEqual({ health: { a: 75 }, killed: false })
    expect(afterHit({ a: 20 }, {}, 'a', 25, 0)).toEqual({ health: { a: 0 }, killed: true })
    expect(afterHit(health, {}, 'c', 25, 0)).toBeNull()
    expect(afterHit({}, {}, 'a', 25, 0)).toBeNull()
    expect(afterHit(undefined, {}, 'a', 25, 0)).toBeNull()
    expect(afterHit({ a: 100 }, { a: { dead: true, protectedUntil: 0 } }, 'a', 25, 0)).toBeNull()
    expect(afterHit({ a: 100 }, { a: { dead: false, protectedUntil: 500 } }, 'a', 25, 400)).toBeNull()
  })

  // The fallback position a client reports for itself is data off the wire.
  it('takes a reported position only when it is a usable point', () => {
    expect(pointFrom({ x: 8, y: 0, z: 15 })).toEqual({ x: 8, y: 0, z: 15 })
    expect(pointFrom({ x: 8, y: 0 })).toBeNull()
    expect(pointFrom({ x: Number.NaN, y: 0, z: 1 })).toBeNull()
    expect(pointFrom({ x: 1e9, y: 0, z: 1 })).toBeNull()
    expect(pointFrom('8,0,15')).toBeNull()
  })

  it('adds 1 to the shooter’s score for a kill', () => {
    expect(addKill(undefined, 'a')).toEqual([{ player: 'a', score: 1 }])
    expect(addKill([{ player: 'b', score: 3 }, { player: 'a', score: 1 }], 'a')).toEqual([
      { player: 'b', score: 3 },
      { player: 'a', score: 2 }
    ])
    expect(addKill([{ p: 'a', pts: 4 }], 'a')).toEqual([{ p: 'a', pts: 5 }])
  })
})
