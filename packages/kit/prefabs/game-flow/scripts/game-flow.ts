// Lobby, countdown, rounds, winners — the piece that runs a game from start to
// end. Everything it decides is decided once, on the server; the sign on the
// placed entity is what every player draws from those decisions.
//
// The flow rides one shared fact, `game.state.flow` — a phase, the instant that
// phase ends, and the number of rounds played. Nothing here is a timer, so a
// player who joins mid-round reads the same countdown as everybody else, and a
// restart lands everyone on the phase the scene is actually in.
//
// A script may end the round itself with game.newRound(); this piece follows it
// rather than fighting it, and in that mode the round length is only a ceiling —
// when the ceiling fires it goes out through game.newRound() too, so a round
// never ends down two different paths. In objective mode there is no ceiling at all:
// the round lasts until a script calls game.newRound(). See ai.md in this folder.
//
// By default the lobby waits for a player to press Start, so entering the scene
// (the editor's Play) never starts a game by itself. When the last player
// leaves (the editor's Stop) the flow goes back to the lobby at round 0, so the
// next Play starts from the lobby too even if the server stayed awake.
import { TextShape, VisibilityComponent, type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { game } from '~runtime/game'
import { onRoundEnd } from '~runtime/roundEnd'
import { mountStatusHud } from '~runtime/statusHud'
import { mountStartButton } from './start-button'
import {
  advanceFlow,
  asFlowFact,
  canPressStart,
  configFromSeconds,
  flowLabels,
  intermissionState,
  lobbyState,
  panelText,
  podiumLine,
  pressStart,
  roundState,
  type FlowConfig,
  type FlowLabels,
  type FlowState
} from './pure/flow'

const FLOW_KEY = 'flow'
const START_REQUEST = 'gameFlow.start'
const ANNOUNCE = 'announce'
const TICK_S = 0.25
const PAINT_S = 0.2
const PODIUM_PLACES = 3

// One Game Flow runs the rounds. A second placed copy still paints its own sign,
// but never drives the phases: two writers on one fact is a fight with no
// winner, and a creator would only see the countdown stutter.
let claimed = false
let clientButton = false

export class GameFlow {
  private primary = false
  private present = new Set<string>()
  private flow: FlowState = lobbyState()
  private accum = 0
  private painted = ''
  private published = ''
  private warnedCeiling = false
  private starting = false

  constructor(
    public src: string,
    public entity: Entity,
    /** Round duration for timer mode and safety ceiling for script mode. */
    public roundSeconds: number = 300,
    /** How long the lobby counts down once enough players are in. */
    public countdownSeconds: number = 10,
    /** How long the winners stay up between rounds. */
    public intermissionSeconds: number = 10,
    /** Players needed before a round starts. */
    public minPlayers: number = 1,
    /** "Start button": the lobby waits until a player presses Start. "enough players": the countdown starts by itself. */
    public startsWhen: 'Start button' | 'enough players' = 'Start button',
    /** End by timer, by script with a time ceiling, or by objective with no time limit. */
    public endsWhen: 'timer' | 'script' | 'objective' = 'timer',
    /** The game.state key the winners come from — the key a Leaderboard shows. */
    public boardKey: string = 'leaderboard',
    public display: '3D text' | '2D UI' = '3D text',
    /** For "2D UI": where the round timer sits on screen. */
    public position: 'top' | 'top left' | 'top right' | 'bottom' = 'top',
    /** The game's name, shown while players gather. Empty shows the lobby label. */
    public gameTitle: string = '',
    public lobbyLabel: string = 'LOBBY',
    /** Shown until a round can start. */
    public waitingLabel: string = 'Waiting for players',
    /** After the waiting label: {present} players in, {needed} to start. */
    public playersLabel: string = '{present}/{needed}',
    public startingLabel: string = 'Starting',
    /** The lobby's line once enough players are in, with a Start button. */
    public pressStartLabel: string = 'Press Start to play',
    public startButtonLabel: string = 'Start',
    /** {round} is the round number. */
    public roundLabel: string = 'ROUND {round}',
    public roundOverLabel: string = 'ROUND {round} OVER',
    /** Under the countdown between rounds; empty hides the line. */
    public nextRoundLabel: string = 'Next round in',
    /** The winners line; {winners} lists them. */
    public winnersLabel: string = 'Round over — {winners}',
    public noWinnersLabel: string = 'Round over — nobody scored.'
  ) {}

  private labelsFor: readonly string[] = []
  private labelsCache: FlowLabels | null = null

  // The 2D panel reads this every frame; rebuild only when an inspector edit changes a label.
  private get labels(): FlowLabels {
    const given = [
      this.gameTitle,
      this.lobbyLabel,
      this.waitingLabel,
      this.playersLabel,
      this.startingLabel,
      this.pressStartLabel,
      this.startButtonLabel,
      this.roundLabel,
      this.roundOverLabel,
      this.nextRoundLabel,
      this.winnersLabel,
      this.noWinnersLabel
    ]
    if (this.labelsCache !== null && given.every((value, i) => value === this.labelsFor[i])) return this.labelsCache
    const [gameTitle, lobby, waiting, players, starting, pressStart, startButton, round, roundOver, nextRound, winners, noWinners] = given
    this.labelsFor = given
    this.labelsCache = flowLabels({ gameTitle, lobby, waiting, players, starting, pressStart, startButton, round, roundOver, nextRound, winners, noWinners })
    return this.labelsCache
  }

  private get manualStart(): boolean {
    return this.startsWhen !== 'enough players'
  }

  private get config(): FlowConfig {
    return configFromSeconds(this.roundSeconds, this.countdownSeconds, this.intermissionSeconds, this.minPlayers)
  }

  start(): void {
    if (isServer()) {
      this.primary = !claimed
      claimed = true
      if (!this.primary) {
        console.log('[gameFlow] a second Game Flow is placed — only the first runs the rounds')
        return
      }
      game.onReady(() => {
        this.flow = lobbyState()
        this.publish()
      })
      game.onPlayerJoin((player) => {
        this.present.add(player)
      })
      game.onPlayerLeave((player) => {
        this.present.delete(player)
        if (this.present.size > 0) return
        this.flow = lobbyState()
        this.publish()
      })
      game.onRequest(START_REQUEST, () => {
        if (!this.manualStart) return { ok: false, reason: 'This game starts by itself' }
        const { state, refused } = pressStart(this.flow, this.config, this.present.size, game.now())
        if (refused === 'running') return { ok: false, reason: 'A game is already running' }
        if (refused === 'players') return { ok: false, reason: 'Waiting for players' }
        this.flow = state
        this.publish()
        return { ok: true }
      })
      // Every round start comes through here — this piece's own and any a script
      // starts — so the two can never both end one round. A round a script ended
      // gets no podium from here: the script that closed it writes its own, and
      // this one would be read from a board the script has not filled yet.
      game.onRoundStart((round) => {
        // Round 1 is the round every scene boots into; the lobby sits in it.
        if (round.number <= 1) return
        this.flow = roundState(this.flow, this.config, game.now(), this.endsWhen !== 'objective')
        this.publish()
      })
      // A game that decides its own winner (a team wiped out) ends the round here and still gets the break.
      onRoundEnd((text) => {
        if (this.flow.phase !== 'round') return false
        this.announceEnd(text.trim())
        this.flow = intermissionState(this.flow, this.config, game.now())
        this.publish()
        return true
      })
      game.every(TICK_S, () => this.tick())
      return
    }
    if (this.manualStart && this.primaryOnClient()) {
      mountStartButton(
        () => ({ show: canPressStart(asFlowFact(game.state[FLOW_KEY]), this.config.minPlayers), label: this.labels.startButton, pending: this.starting }),
        () => this.askStart()
      )
    }
    if (this.display === '2D UI') {
      VisibilityComponent.createOrReplace(this.entity, { visible: false })
      TextShape.deleteFrom(this.entity)
      mountStatusHud(this.position, () => {
        const [label, value = '', detail] = this.text().split('\n')
        return { label, value, detail }
      })
    }
  }

  update(dt: number): void {
    if (isServer() || this.display === '2D UI') { return }
    this.accum += dt
    if (this.accum < PAINT_S) return
    this.accum = 0
    this.paint()
  }

  // Two placed copies paint two signs, but one Start button is enough.
  private primaryOnClient(): boolean {
    const first = !clientButton
    clientButton = true
    return first
  }

  private askStart(): void {
    if (this.starting) return
    this.starting = true
    game.request<{ ok: boolean; reason?: string }>(START_REQUEST).then((reply) => {
      if (reply?.ok !== true) console.log(`[gameFlow] Start was refused: ${reply?.reason ?? 'no answer'}`)
    }).catch((error: unknown) => {
      console.log(`[gameFlow] could not reach the server to start: ${String(error)}`)
    }).finally(() => {
      this.starting = false
    })
  }

  private tick(): void {
    const config = this.config
    const { state, action } = advanceFlow(this.flow, config, this.present.size, game.now(), this.manualStart)
    this.flow = state
    if (action === 'startRound') {
      game.newRound()
      return
    }
    if (action === 'endRound') {
      // In script mode the deadline is only a ceiling, and ending the round here
      // would skip the script's own close — its payout, its podium, its teleport
      // home — with nothing printed. Go out the same door a script goes out.
      if (this.endsWhen === 'script') {
        this.warnCeiling()
        game.newRound()
        return
      }
      this.announcePodium()
      this.flow = intermissionState(this.flow, config, game.now())
    }
    this.publish()
  }

  // `win` puts the line on a drawn UI style's win banner; a round nobody scored in is only a line
  private announceEnd(own: string): void {
    const text = own === '' ? podiumLine(game.state[this.boardKey], PODIUM_PLACES, this.labels) : own
    game.broadcast(ANNOUNCE, { text, ...(text === this.labels.noWinners ? {} : { win: true }) })
  }

  private warnCeiling(): void {
    if (this.warnedCeiling) return
    this.warnedCeiling = true
    console.log(
      '[server] Game Flow: The round hit its time ceiling — call game.newRound() from your script, or raise the ceiling.'
    )
  }

  private announcePodium(): void {
    this.announceEnd('')
  }

  private publish(): void {
    const fact = { ...this.flow, present: this.present.size }
    const json = JSON.stringify(fact)
    // 4 Hz of an unchanged fact is 4 Hz of wire traffic for nothing.
    if (json === this.published) return
    this.published = json
    game.setState({ [FLOW_KEY]: fact })
  }

  private text(): string {
    const fact = asFlowFact(game.state[FLOW_KEY])
    return panelText(fact, game.now(), this.endsWhen === 'timer', this.config.minPlayers, this.labels, this.manualStart)
  }

  private paint(): void {
    const text = this.text()
    if (text === this.painted) return
    this.painted = text
    TextShape.createOrReplace(this.entity, {
      text,
      fontSize: 3,
      textColor: { r: 1, g: 1, b: 1, a: 1 },
      outlineColor: { r: 0, g: 0, b: 0 },
      outlineWidth: 0.1
    })
  }
}
