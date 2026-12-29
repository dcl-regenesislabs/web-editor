// Prop hunt: hiders turn into props, hunters find and shoot them. The prefab ships
// its props (pure/props.ts) and places a few of each as decoys; a creator can list
// scene models instead.
//
// It rides Game Flow: each Game Flow round is one match. When the round starts the
// server splits the players into two teams and gives each hider a disguise; hiders
// get `hideSeconds` to find a spot while hunters wait blind, then hunters shoot until
// every hider is found or `huntSeconds` run out. The server ends the round through
// Game Flow (runtime/roundEnd), so the result line and the break are Game Flow's.
//
// The whole match is one fact, `game.state.propHunt`, and the phase comes from its
// deadlines on the shared clock — see pure/hunt.ts. A hunter's client flies its own
// bullets and reports what they touch; the server checks the hit could have happened.
import {
  AvatarModifierArea,
  AvatarModifierType,
  InputAction,
  InputModifier,
  PointerEventType,
  Transform,
  engine,
  inputSystem,
  type Entity,
  type PBInputModifier
} from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { movePlayerTo } from '~system/RestrictedActions'
import { game, positionWaived, reportProblem, type Player } from '~runtime/game'
import type { EntityNames } from '~runtime/authoring'
import { declareTouchButtons } from '~runtime/hudLayout'
import { actionIcon } from '~runtime/actionIcons'
import { playerPositions } from '~runtime/playerPositions'
import { endRound } from '~runtime/roundEnd'
import { entityPosition } from '~runtime/sceneNames'
import { clearDisguises, showHit, syncDisguises } from './disguises'
import { mountHuntHud, type HuntHudView } from './hud'
import { aimFromCamera, clearShots, spawnShot, syncGuns, tickShots, type Vec3 } from './shots'
import {
  MAX_RANGE_M,
  addWins,
  afterHit,
  asHuntFact,
  decide,
  hidersLeft,
  huntConfig,
  huntPhase,
  isFound,
  nameList,
  newMatch,
  refuseHit,
  sameName,
  secondsLeft,
  teamOf,
  winsBoard,
  withoutPlayer,
  type HuntFact,
  type HuntPhase,
  type Team
} from './pure/hunt'
import { disguiseNames, shippedProp } from './pure/props'

const HUNT_KEY = 'propHunt'
const WINS_KEY = 'propHunt.wins'
const DISGUISE_REQUEST = 'propHunt.disguise'
const HIT_REQUEST = 'propHunt.hit'
const FIRE_REQUEST = 'propHunt.fire'
const SHOT = 'propHunt.shot'
const SETTLE_S = 0.25
const FIRE_GAP_S = 0.3
// Covers any scene the editor makes; the engine only applies it inside the scene.
const HIDE_AREA = { x: 1000, y: 400, z: 1000 }

let claimed = false

function prefabBase(src: string): string {
  const dir = /\.tsx?$/.test(src) ? src.slice(0, Math.max(0, src.lastIndexOf('/'))) : src
  return dir.replace(/\/+$/, '').replace(/\/?scripts$/, '')
}

function vec(value: unknown): Vec3 | null {
  if (typeof value !== 'object' || value === null) return null
  const record = value as Record<string, unknown>
  const [x, y, z] = [record.x, record.y, record.z]
  if (typeof x !== 'number' || typeof y !== 'number' || typeof z !== 'number') return null
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null
  return { x, y, z }
}

export class PropHunt {
  private primary = false
  private present = new Set<Player>()
  private lastHit = new Map<Player, number>()
  private lastFire = new Map<Player, number>()
  private warnedFlow = false
  private base = ''
  private names: string[] = []
  private me = ''
  private movedFor = ''
  private frozen: { restore: PBInputModifier | null; wrote: string } | null = null
  private hideArea: Entity | null = null
  private hidden = ''
  private fireCooldown = 0
  private choosing = false
  private dropTouch: (() => void) | null = null
  private touchFor = ''
  private seenHealth: Record<string, number> = {}
  private seenRound = ''

  constructor(
    public src: string,
    public entity: Entity,
    /** What hiders can turn into, by name. Empty: the props that come with Prop Hunt (Chair, Clay Pot, Fern Pot, Cardboard Box, Lamp Post, Bird Fountain, Blue Bicycle, Red Bicycle, Umbrella Table). A name can also be a model in the scene. */
    public disguises: EntityNames = '',
    /** Seconds hiders get to pick a disguise and find a spot while hunters wait blind. */
    public hideSeconds: number = 30,
    /** Seconds hunters get to find every hider. If any hider is still in when they run out, hiders win. */
    public huntSeconds: number = 180,
    /** Hits that find a hider. */
    public hitsToFind: number = 10,
    /** Where hiders start each match. Leave empty to start where they stand. */
    public hidersStart: Entity = 0 as Entity,
    /** Where hunters wait while hiders hide. Leave empty to wait where they stand. */
    public huntersStart: Entity = 0 as Entity,
    /** The game.state key the wins board is written to: one row per player, wins as the score. Point a Leaderboard at it. */
    public boardKey: string = 'leaderboard'
  ) {}

  start(): void {
    this.primary = !claimed
    claimed = true
    if (!this.primary) {
      console.log('[propHunt] a second Prop Hunt is placed — only the first runs the matches')
      return
    }
    this.base = prefabBase(this.src)
    this.names = disguiseNames(nameList(this.disguises))
    if (isServer()) {
      this.startServer()
      return
    }
    this.startClient()
  }

  update(dt: number): void {
    if (!this.primary || isServer()) return
    this.tickClient(dt)
  }

  private get config() {
    return huntConfig(this.hideSeconds, this.huntSeconds, this.hitsToFind)
  }

  private fact(): HuntFact | null {
    return asHuntFact(game.state[HUNT_KEY])
  }

  private roundRunning(): boolean {
    const flow = game.state.flow
    return typeof flow === 'object' && flow !== null && (flow as { phase?: unknown }).phase === 'round'
  }

  // ---- server ----

  private startServer(): void {
    game.onReady(() => {
      const wins = this.wins()
      game.setState({ [HUNT_KEY]: null, [this.boardKey]: winsBoard(wins) })
    })
    game.onPlayerJoin((player) => {
      this.present.add(player)
    })
    game.onPlayerLeave((player) => {
      this.present.delete(player)
      this.lastHit.delete(player)
      this.lastFire.delete(player)
      const fact = this.fact()
      if (fact === null || fact.winner !== '') return
      const next = withoutPlayer(fact, player)
      if (next.winner !== '' && this.roundRunning()) this.finish(next, next.winner, true)
      else this.write(next)
    })
    game.onRoundStart((round) => {
      // Game Flow's lobby sits in the boot round; a match starts with the first round it starts
      if (round.number <= 1) {
        game.setState({ [HUNT_KEY]: null })
        return
      }
      this.lastHit.clear()
      this.lastFire.clear()
      this.write(newMatch(round.id, [...this.present], this.names, this.config, game.now(), Math.random))
    })
    game.onRequest<{ name?: unknown }>(DISGUISE_REQUEST, (data, player) => {
      const fact = this.fact()
      const wanted = typeof data?.name === 'string' ? data.name : ''
      const phase = huntPhase(fact, this.roundRunning(), game.now())
      if (fact === null || (phase !== 'hiding' && phase !== 'hunting')) return { ok: false, reason: 'No match running' }
      if (!fact.hiders.includes(player) || isFound(fact, player)) return { ok: false, reason: 'Only a hider in play can change' }
      const name = this.names.find((candidate) => sameName(candidate, wanted))
      if (name === undefined) return { ok: false, reason: 'Not a disguise in this game' }
      this.write({ ...fact, disguise: { ...fact.disguise, [player]: name } })
      return { ok: true }
    })
    game.onRequest<{ origin?: unknown; direction?: unknown }>(FIRE_REQUEST, (data, player) => {
      const fact = this.fact()
      if (fact === null || !fact.hunters.includes(player)) return { ok: false }
      if (huntPhase(fact, this.roundRunning(), game.now()) !== 'hunting') return { ok: false }
      const now = game.now()
      if (now - (this.lastFire.get(player) ?? 0) < FIRE_GAP_S * 1000 * 0.8) return { ok: false }
      const origin = vec(data?.origin)
      const direction = vec(data?.direction)
      const feet = game.positionOf(player)
      if (origin === null || direction === null || (feet === null && !positionWaived(player))) return { ok: false }
      // a shot starts at the hunter's camera, which a Camera Rig can hold far away
      if (feet !== null && Math.hypot(origin.x - feet.x, origin.y - feet.y, origin.z - feet.z) > MAX_RANGE_M) return { ok: false }
      this.lastFire.set(player, now)
      game.broadcast(SHOT, { by: player, origin, direction })
      return { ok: true }
    })
    game.onRequest<{ target?: unknown }>(HIT_REQUEST, (data, player) => {
      const fact = this.fact()
      const target = typeof data?.target === 'string' ? data.target.toLowerCase() : ''
      if (fact === null || !this.roundRunning()) return { ok: false, reason: 'No match running' }
      const refused = refuseHit({
        fact, shooter: player, target, nowMs: game.now(),
        shooterAt: game.positionOf(player), targetAt: game.positionOf(target),
        waived: positionWaived(player) || positionWaived(target),
        lastHitMs: this.lastHit.get(player) ?? 0
      })
      if (refused !== null) return { ok: false, reason: refused }
      this.lastHit.set(player, game.now())
      const next = afterHit(fact, target)
      this.write(next)
      return { ok: true, left: next.health[target] ?? 0 }
    })
    game.every(SETTLE_S, () => this.settle())
  }

  private write(fact: HuntFact): void {
    game.setState({ [HUNT_KEY]: fact })
    this.settle()
  }

  private wins(): Record<string, number> {
    const saved = game.saved.get<Record<string, number>>(WINS_KEY)
    return typeof saved === 'object' && saved !== null ? saved : {}
  }

  private settle(): void {
    const fact = this.fact()
    if (fact === null || fact.winner !== '' || !this.roundRunning()) return
    const winner = decide(fact, game.now())
    // a player alone in the round, hiding from nobody, plays it without a win
    if (winner !== '') this.finish(fact, winner, fact.hunters.length > 0)
  }

  private finish(fact: HuntFact, winner: Team, counts: boolean): void {
    game.setState({ [HUNT_KEY]: { ...fact, winner } })
    if (counts) {
      const wins = addWins(this.wins(), winner === 'hunters' ? fact.hunters : fact.hiders)
      game.saved.set(WINS_KEY, wins)
      game.setState({ [this.boardKey]: winsBoard(wins) })
    }
    const left = hidersLeft(fact).length
    const text = winner === 'hunters'
      ? 'Hunters win — every prop was found!'
      : `Props win — ${left} ${left === 1 ? 'prop' : 'props'} never found!`
    if (!endRound(text) && !this.warnedFlow) {
      this.warnedFlow = true
      reportProblem('Prop Hunt', 'Place Game Flow with endsWhen "script": Prop Hunt plays one match per Game Flow round and ends it there.')
    }
  }

  // ---- client ----

  private startClient(): void {
    game.onBroadcast<{ by?: unknown; origin?: unknown; direction?: unknown }>(SHOT, (data) => {
      const origin = vec(data?.origin)
      const direction = vec(data?.direction)
      if (origin === null || direction === null || typeof data?.by !== 'string' || data.by === this.me) return
      if (this.fact()?.hunters.includes(data.by) !== true) return
      spawnShot(this.base, data.by, origin, direction, false)
    })
    mountHuntHud(() => this.view(), { previous: () => this.cycle(-1), next: () => this.cycle(1) })
  }

  private tickClient(dt: number): void {
    this.me = this.localWallet()
    const fact = this.fact()
    const phase = huntPhase(fact, this.roundRunning(), game.now())
    const team = teamOf(fact, this.me)
    const active = fact !== null && (phase === 'hiding' || phase === 'hunting')

    this.hideAvatars(active ? fact.hunters : null)
    syncDisguises(this.base, active ? this.disguisesInPlay(fact) : {}, dt)
    this.watchHits(fact)
    syncGuns(this.base, active ? fact.hunters : [], this.me)
    this.freeze(phase === 'hiding' && team === 'hunters')
    if (active && fact.round !== this.movedFor && team !== null) {
      this.movedFor = fact.round
      this.goToStart(team === 'hunters' ? this.huntersStart : this.hidersStart)
    }
    if (!active) {
      clearShots()
      if (phase === 'idle') clearDisguises()
    }

    const hunting = phase === 'hunting' && team === 'hunters'
    const hiding = active && team === 'hiders' && !isFound(fact, this.me)
    this.touchButtons(hunting ? 'hunter' : hiding ? 'hider' : '')
    this.fireCooldown = Math.max(0, this.fireCooldown - dt)
    if (hunting && this.firePressed()) this.fire()
    if (hiding) {
      if (inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)) this.cycle(1)
      if (inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)) this.cycle(-1)
    }
    const targets = fact === null ? [] : playerPositions().filter((seen) =>
      seen.address !== this.me && fact.hiders.includes(seen.address) && !isFound(fact, seen.address))
    tickShots(dt, targets, (player) => this.reportHit(player))
  }

  private localWallet(): string {
    return playerPositions().find((seen) => seen.local)?.address ?? this.me
  }

  private disguisesInPlay(fact: HuntFact): Record<string, string> {
    const out: Record<string, string> = {}
    for (const hider of hidersLeft(fact)) {
      const name = fact.disguise[hider]
      if (name !== undefined) out[hider] = name
    }
    return out
  }

  // Every avatar but the hunters' is hidden while a match runs: a hider is only their prop.
  private hideAvatars(hunters: readonly string[] | null): void {
    const signature = hunters === null ? '' : `on:${[...hunters].sort().join(',')}`
    if (signature === this.hidden) return
    this.hidden = signature
    if (hunters === null) {
      if (this.hideArea !== null) AvatarModifierArea.deleteFrom(this.hideArea)
      return
    }
    if (this.hideArea === null) {
      this.hideArea = engine.addEntity()
      Transform.create(this.hideArea, { position: entityPosition(this.entity) ?? { x: 0, y: 0, z: 0 } })
    }
    AvatarModifierArea.createOrReplace(this.hideArea, {
      area: HIDE_AREA,
      modifiers: [AvatarModifierType.AMT_HIDE_AVATARS, AvatarModifierType.AMT_DISABLE_PASSPORTS],
      excludeIds: [...hunters]
    })
  }

  // On top of whatever else limits the player (Sea's jump and glide), and put back as it was unless the
  // game wrote its own modifier meanwhile: that one stands.
  private freeze(on: boolean): void {
    if (on === (this.frozen !== null)) return
    if (on) {
      const before = InputModifier.getOrNull(engine.PlayerEntity)
      InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
      this.frozen = {
        restore: before === null ? null : JSON.parse(JSON.stringify(before)) as PBInputModifier,
        wrote: JSON.stringify(InputModifier.getOrNull(engine.PlayerEntity))
      }
      return
    }
    const frozen = this.frozen
    this.frozen = null
    if (frozen === null || JSON.stringify(InputModifier.getOrNull(engine.PlayerEntity)) !== frozen.wrote) return
    if (frozen.restore === null) InputModifier.deleteFrom(engine.PlayerEntity)
    else InputModifier.createOrReplace(engine.PlayerEntity, frozen.restore)
  }

  private goToStart(marker: Entity): void {
    if (marker === (0 as Entity)) return
    const position = entityPosition(marker)
    if (position === null) return
    void movePlayerTo({ newRelativePosition: { ...position } }).catch((error: unknown) => {
      console.log(`[propHunt] could not move the player to the start: ${String(error)}`)
    })
  }

  private touchButtons(role: '' | 'hunter' | 'hider'): void {
    if (role === this.touchFor) return
    this.touchFor = role
    if (this.dropTouch !== null) this.dropTouch()
    this.dropTouch = null
    if (role === 'hunter') {
      this.dropTouch = declareTouchButtons([{ action: InputAction.IA_PRIMARY, icon: actionIcon('attack') }], { main: InputAction.IA_PRIMARY })
    } else if (role === 'hider') {
      this.dropTouch = declareTouchButtons([InputAction.IA_PRIMARY, InputAction.IA_SECONDARY], { main: InputAction.IA_PRIMARY })
    }
  }

  // every viewer reads hits from the shared health, so a hit blinks the prop on every screen
  private watchHits(fact: HuntFact | null): void {
    if (fact === null || fact.round !== this.seenRound) {
      this.seenRound = fact?.round ?? ''
      this.seenHealth = fact === null ? {} : { ...fact.health }
      return
    }
    for (const [player, health] of Object.entries(fact.health)) {
      if (health < (this.seenHealth[player] ?? health)) showHit(player, health / this.config.hits)
    }
    this.seenHealth = { ...fact.health }
  }

  private firePressed(): boolean {
    return inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN) ||
      inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)
  }

  private fire(): void {
    if (this.fireCooldown > 0) return
    const aim = aimFromCamera()
    if (aim === null) return
    this.fireCooldown = FIRE_GAP_S
    spawnShot(this.base, this.me, aim.origin, aim.direction, true)
    game.request(FIRE_REQUEST, aim).catch((error: unknown) => {
      console.log(`[propHunt] the shot did not reach the server: ${String(error)}`)
    })
  }

  private reportHit(target: string): void {
    game.request<{ ok: boolean; reason?: string }>(HIT_REQUEST, { target }).then((reply) => {
      if (reply?.ok !== true && reply?.reason !== 'too fast') console.log(`[propHunt] hit not counted: ${reply?.reason ?? 'no answer'}`)
    }).catch((error: unknown) => {
      console.log(`[propHunt] the hit did not reach the server: ${String(error)}`)
    })
  }

  private cycle(step: number): void {
    const fact = this.fact()
    if (fact === null || this.choosing || this.names.length === 0) return
    const current = fact.disguise[this.me] ?? ''
    const at = this.names.findIndex((name) => sameName(name, current))
    const next = this.names[(Math.max(0, at) + step + this.names.length) % this.names.length]
    this.choosing = true
    game.request<{ ok: boolean; reason?: string }>(DISGUISE_REQUEST, { name: next }).then((reply) => {
      if (reply?.ok !== true) console.log(`[propHunt] disguise refused: ${reply?.reason ?? 'no answer'}`)
    }).catch((error: unknown) => {
      console.log(`[propHunt] could not change disguise: ${String(error)}`)
    }).finally(() => {
      this.choosing = false
    })
  }

  private view(): HuntHudView {
    const fact = this.fact()
    const phase: HuntPhase = huntPhase(fact, this.roundRunning(), game.now())
    if (fact === null || phase === 'idle') return { hud: {}, picker: null, blind: null }
    const team = teamOf(fact, this.me)
    const timer = secondsLeft(fact, phase, game.now())
    const left = hidersLeft(fact).length
    const hud = {
      timer,
      warnBelow: 10,
      score: left,
      scoreLabel: 'Props left',
      objective: this.objective(phase, team, fact),
      status: team === 'hiders' ? this.hiderStatus(fact) : null,
      tone: team === 'hiders' && isFound(fact, this.me) ? 'danger' as const : 'normal' as const
    }
    const name = fact.disguise[this.me]
    const picker = team === 'hiders' && !isFound(fact, this.me) && name !== undefined && phase !== 'over'
      ? { name, thumb: this.thumb(name), index: Math.max(0, this.names.findIndex((candidate) => sameName(candidate, name))), count: this.names.length }
      : null
    const blind = phase === 'hiding' && team === 'hunters' ? { title: 'The props are hiding…', seconds: timer ?? 0 } : null
    return { hud, picker, blind }
  }

  private thumb(name: string): string {
    const shipped = shippedProp(name)
    if (shipped === null || shipped.thumb === '') return ''
    return this.base === '' ? shipped.thumb : `${this.base}/${shipped.thumb}`
  }

  private objective(phase: HuntPhase, team: 'hunters' | 'hiders' | null, fact: HuntFact): string {
    if (phase === 'over') return fact.winner === 'hunters' ? 'Hunters win!' : 'Props win!'
    if (team === null) return 'Watching this match — join the next one'
    if (team === 'hunters') return phase === 'hiding' ? 'You are a HUNTER — wait…' : 'You are a HUNTER — find the props and shoot them'
    if (isFound(fact, this.me)) return 'You were found — watch the rest of the hunt'
    return phase === 'hiding' ? 'You are a PROP — pick a disguise and hide!' : 'You are a PROP — stay still and blend in'
  }

  private hiderStatus(fact: HuntFact): string {
    if (isFound(fact, this.me)) return 'Found'
    return `Hits left ${fact.health[this.me] ?? 0}/${this.config.hits}`
  }
}
