// A board on a panel. It reads one `game.state` key and paints it — nothing
// here decides a score, and nothing here stores one. The server writes the rows
// (see ai.md in this folder for the idiom); two boards pointed at two keys are
// two independent boards in one scene, and two pointed at the same key show the
// same thing on both walls.
//
// The board is board.glb (made by scripts/generate-leaderboard.mjs) and two text
// children; the script writes only their `text` and colour. A child named "Board Title" gets the
// title, the places are drawn as cards (board-cards.ts) and the other text child
// only says the board is empty; with no such child (boards placed before 1.9.0)
// the one text child gets the title and the places as text.
// The text sits on the panel's -z face, where players read it (a TextShape reads
// from -z); a replacement model must face the same way.
// A card board takes its colours from the scene's UI Theme (accent and Dark/Light),
// so it matches the game's HUDs: each part of board.glb is repainted by name through
// GltfNodeModifiers. With no theme placed it is blue, as the model ships.
import { GltfContainer, GltfNodeModifiers, Name, TextShape, Transform, VisibilityComponent, engine, type Entity } from '@dcl/sdk/ecs'
import { Color3, Color4 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'
import { game } from '~runtime/game'
import { boardPalette, boardRows, clampRows, prefabBase, renderPanel, type BoardColor, type BoardPalette } from './pure/board'
import { BoardCards } from './board-cards'
import { runBoardKey } from '~runtime/pure/runBoard'
import { playerName } from '~runtime/playerPositions'
import { mountLeaderboardHud } from './leaderboard-hud'
import { sceneUiTheme } from '~runtime/uiTheme'

const NAME_REFRESH_S = 1
const TITLE_CHILD = 'Board Title'
// board.glb's parts and the palette colour each takes; the star stays gold
const THEMED_PARTS: Array<{ path: string; colour: (p: BoardPalette) => BoardColor; glow: number; metallic?: number }> = [
  { path: 'panel', colour: (p) => p.frame, glow: 0.4 },
  { path: 'frame', colour: (p) => p.trim, glow: 0.4 },
  { path: 'header', colour: (p) => p.header, glow: 0.4 },
  { path: 'medallion', colour: (p) => p.deep, glow: 0.4 },
  { path: 'legs', colour: (p) => ({ r: p.header.r * 0.55, g: p.header.g * 0.55, b: p.header.b * 0.55, a: 1 }), glow: 0, metallic: 0.5 }
]
// the blue the board shows in a scene with no UI Theme, as board.glb ships
const NO_THEME_ACCENT = '#2F86EB'

const EMPTY_TIMES = 'No times yet — be the first!'
const EMPTY_SCORES = 'No scores yet — be the first!'

export class Leaderboard {
  private panel: Entity | null = null
  private titleText: Entity | null = null
  private painted = ''
  private paintedTitle = ''
  private cards: BoardCards | null = null
  private themed = ''

  constructor(
    public src: string,
    public entity: Entity,
    /** The panel's title. */
    public title: string = 'Leaderboard',
    /** For "State key": the game.state key containing the server's scores. */
    public boardKey: string = 'leaderboard',
    /** For "State key": highest keeps points, lowest keeps best times. */
    public sort: 'desc' | 'asc' = 'desc',
    /** How many places the panel lists. */
    public rows: number = 5,
    public source: 'State key' | 'Run best times' = 'State key',
    /** For "Run best times": match the Course Id on Run Progress. */
    public courseId: string = 'course',
    public display: '3D panel' | '2D UI' = '3D panel',
    /** For "2D UI": the side of the screen. */
    public position: 'left' | 'right' = 'right'
  ) {}

  start(): void {
    if (isServer()) { return }
    if (this.display === '2D UI') {
      VisibilityComponent.createOrReplace(this.entity, { visible: false, propagateToChildren: true })
      mountLeaderboardHud(this.position, () => this.content())
      return
    }
    this.findTexts()
    if (this.titleText !== null) this.cards = new BoardCards(this.entity, prefabBase(this.src), clampRows(this.rows), this.palette())
    game.onStateChange(() => this.repaint())
    // Avatar names arrive after the rows do, and with no state change to repaint on.
    let wait = 0
    engine.addSystem((dt) => {
      wait += dt
      if (wait < NAME_REFRESH_S) return
      wait = 0
      this.repaint()
    })
    this.repaint()
  }

  private repaint(): void {
    const content = this.content()
    if (this.titleText === null) {
      this.paint(renderPanel(content.title, content.rows, content.sort, content.empty))
      return
    }
    this.applyTheme()
    this.paintTitle(content.title.trim().toUpperCase())
    // the places are cards; the text child only says the board is empty
    this.paint(content.rows.length === 0 ? content.empty : ' ')
    this.cards?.paint(content.rows, content.sort)
  }

  private content() {
    const runs = this.source === 'Run best times'
    const sort: 'asc' | 'desc' = runs ? 'asc' : this.sort
    const rows = boardRows(game.state[runs ? runBoardKey(this.courseId) : this.boardKey], sort, clampRows(this.rows))
      .map((row) => ({ ...row, name: playerName(row.player) ?? row.name }))
    return { title: this.title, sort, rows,
      empty: sort === 'asc' ? EMPTY_TIMES : EMPTY_SCORES }
  }

  // The text lives on children so the panel's shapes can be replaced without touching it.
  private findTexts(): void {
    for (const [entity, transform] of engine.getEntitiesWith(Transform)) {
      if (transform.parent !== this.entity) continue
      if (TextShape.getOrNull(entity) === null) continue
      if (Name.getOrNull(entity)?.value === TITLE_CHILD) this.titleText ??= entity
      else this.panel ??= entity
    }
    this.panel ??= this.entity
  }

  private palette(): BoardPalette {
    const theme = sceneUiTheme(NO_THEME_ACCENT)
    return boardPalette({ accent: theme.accent, panel: theme.panel, text: theme.text })
  }

  // Checked on every repaint, so picking another accent while playing restyles the board too.
  private applyTheme(): void {
    const palette = this.palette()
    const key = JSON.stringify(palette)
    if (key === this.themed) return
    this.themed = key
    if (GltfContainer.getOrNull(this.entity) !== null) {
      GltfNodeModifiers.createOrReplace(this.entity, {
        modifiers: THEMED_PARTS.map((part) => ({ path: part.path, material: this.material(part.colour(palette), part.glow, part.metallic ?? 0) }))
      })
    }
    this.textColor(this.titleText, palette.onHeader)
    this.textColor(this.panel, palette.onFrame)
    this.cards?.setPalette(palette)
  }

  private material(color: BoardColor, glow: number, metallic: number) {
    return {
      material: {
        $case: 'pbr' as const,
        pbr: {
          albedoColor: Color4.create(color.r, color.g, color.b, 1),
          emissiveColor: Color3.create(color.r, color.g, color.b),
          emissiveIntensity: glow,
          metallic,
          roughness: 0.6
        }
      }
    }
  }

  private textColor(entity: Entity | null, color: BoardColor): void {
    const shape = entity === null ? null : TextShape.getMutableOrNull(entity)
    if (shape !== null) shape.textColor = Color4.create(color.r, color.g, color.b, 1)
  }

  private paintTitle(text: string): void {
    const title = this.titleText
    if (title === null || text === this.paintedTitle) return
    this.paintedTitle = text
    const shape = TextShape.getMutableOrNull(title)
    if (shape !== null) shape.text = text
  }

  private paint(text: string): void {
    const panel = this.panel
    if (panel === null || text === this.painted) return
    this.painted = text
    const shape = TextShape.getMutableOrNull(panel)
    if (shape !== null) {
      shape.text = text
      return
    }
    TextShape.createOrReplace(panel, { text, fontSize: 0.6, textWrapping: true, width: 1.5 })
  }
}
