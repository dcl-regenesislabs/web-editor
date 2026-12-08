// The places on a 3D board as cards, one per row: a rank badge (gold, silver and
// bronze for the podium), the player's avatar in a circle, the name, a divider and
// the score. Built under the board's root on each client, so it follows the board
// when it is moved or turned, and sized to the board's `rows` setting. Colours come
// from a BoardPalette (the scene's UI Theme); the podium's metals stay fixed.
import {
  Material,
  MaterialTransparencyMode,
  MeshRenderer,
  TextAlignMode,
  TextShape,
  Transform,
  VisibilityComponent,
  engine,
  type Entity
} from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'
import { fitName, formatScore, rankTone, rowLabel, rowSlots, type BoardColor, type BoardPalette, type BoardRow, type BoardSort, type RankTone } from './pure/board'

// root-local metres: the strip between the header and the footer, on the panel's -z face
const TOP = 4.13
const BOTTOM = 1.42
const GAP = 0.035
const WIDTH = 3.9
const FACE = -0.09
const NAME_CHARS = 16

const METALS: Record<Exclude<RankTone, 'plain'>, Color4> = {
  gold: Color4.create(0.98, 0.74, 0.25, 1),
  silver: Color4.create(0.7, 0.75, 0.82, 1),
  bronze: Color4.create(0.8, 0.46, 0.17, 1)
}
const DARK = Color4.create(0.08, 0.07, 0.12, 1)
const color4 = (c: BoardColor): Color4 => Color4.create(c.r, c.g, c.b, 1)

interface Row { root: Entity; card: Entity; divider: Entity; rank: Entity; avatar: Entity; name: Entity; score: Entity; badge: Entity; painted: string }

export class BoardCards {
  private readonly rows: Row[] = []
  private readonly textures: { row: string; badge: string; circle: string }

  constructor(private readonly board: Entity, base: string, count: number, private palette: BoardPalette) {
    const at = (file: string): string => (base === '' ? `textures/${file}` : `${base}/textures/${file}`)
    this.textures = { row: at('row.png'), badge: at('badge.png'), circle: at('circle.png') }
    for (const slot of rowSlots(count, TOP, BOTTOM, GAP)) this.rows.push(this.build(slot.y, slot.height))
  }

  /** Recolours every card, e.g. when the creator picks another UI Theme accent. */
  setPalette(palette: BoardPalette): void {
    this.palette = palette
    for (const row of this.rows) {
      this.tint(row.card, this.textures.row, color4(palette.card))
      this.glow(row.divider, color4(palette.divider))
      row.painted = ''
    }
  }

  paint(rows: BoardRow[], sort: BoardSort): void {
    this.rows.forEach((row, i) => {
      const data = rows[i]
      // the board repaints every second for late avatar names; a row that did not change is left alone
      const key = data === undefined ? '' : `${data.rank}|${data.player}|${rowLabel(data)}|${data.score}`
      if (key === row.painted) return
      row.painted = key
      VisibilityComponent.createOrReplace(row.root, { visible: data !== undefined, propagateToChildren: true })
      if (data === undefined) return
      const tone = rankTone(data.rank)
      const p = this.palette
      this.setText(row.rank, `${data.rank}`, tone === 'plain' ? color4(p.onPlainBadge) : DARK)
      this.tint(row.badge, this.textures.badge, tone === 'plain' ? color4(p.plainBadge) : METALS[tone])
      this.setText(row.name, fitName(rowLabel(data), NAME_CHARS), color4(p.onCard))
      this.setText(row.score, formatScore(data.score, sort), color4(p.onCard))
      Material.setPbrMaterial(row.avatar, {
        texture: Material.Texture.Avatar({ userId: data.player }),
        alphaTexture: Material.Texture.Common({ src: this.textures.circle }),
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST,
        alphaTest: 0.5
      })
    })
  }

  private build(y: number, height: number): Row {
    const root = this.child(this.board, Vector3.create(0, y, 0), Vector3.One())
    const card = this.child(root, Vector3.create(0, 0, FACE), Vector3.create(WIDTH, height, 0.01))
    MeshRenderer.setBox(card)
    this.tint(card, this.textures.row, color4(this.palette.card))
    const side = height * 0.72
    const badgeX = -WIDTH / 2 + 0.08 + side / 2
    const badge = this.child(root, Vector3.create(badgeX, 0, FACE - 0.01), Vector3.create(side, side, 0.01))
    MeshRenderer.setBox(badge)
    const rank = this.text(root, badgeX, height * 5.2, TextAlignMode.TAM_MIDDLE_CENTER)
    const face = height * 0.82
    const avatarX = badgeX + side / 2 + 0.08 + face / 2
    const avatar = this.child(root, Vector3.create(avatarX, 0, FACE - 0.01), Vector3.create(face, face, 0.01))
    MeshRenderer.setBox(avatar)
    const name = this.text(root, avatarX + face / 2 + 0.1, height * 4.8, TextAlignMode.TAM_MIDDLE_LEFT)
    const dividerX = WIDTH / 2 - 0.7
    const divider = this.child(root, Vector3.create(dividerX, 0, FACE - 0.01), Vector3.create(0.012, height * 0.7, 0.01))
    MeshRenderer.setBox(divider)
    this.glow(divider, color4(this.palette.divider))
    const score = this.text(root, (dividerX + WIDTH / 2) / 2, height * 5.6, TextAlignMode.TAM_MIDDLE_CENTER)
    VisibilityComponent.create(root, { visible: false, propagateToChildren: true })
    return { root, card, divider, rank, avatar, name, score, badge, painted: '' }
  }

  private child(parent: Entity, position: Vector3, scale: Vector3): Entity {
    const entity = engine.addEntity()
    Transform.create(entity, { parent, position, scale })
    return entity
  }

  private text(parent: Entity, x: number, fontSize: number, textAlign: TextAlignMode): Entity {
    const entity = this.child(parent, Vector3.create(x, 0, FACE - 0.02), Vector3.One())
    TextShape.create(entity, { text: '', fontSize, textAlign, textWrapping: false, font: 2, textColor: color4(this.palette.onCard), outlineWidth: 0 })
    return entity
  }

  private setText(entity: Entity, text: string, color: Color4): void {
    const shape = TextShape.getMutable(entity)
    if (shape.text !== text) shape.text = text
    shape.textColor = color
  }

  private glow(entity: Entity, color: Color4): void {
    Material.setPbrMaterial(entity, { albedoColor: color, emissiveColor: Color3.create(color.r, color.g, color.b), emissiveIntensity: 0.6 })
  }

  // a white texture tinted by the colour, with a little glow so it reads in a dark scene
  private tint(entity: Entity, src: string, color: Color4): void {
    Material.setPbrMaterial(entity, {
      texture: Material.Texture.Common({ src }),
      albedoColor: color,
      emissiveColor: Color3.create(color.r, color.g, color.b),
      emissiveIntensity: 0.5,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST,
      alphaTest: 0.5
    })
  }
}
