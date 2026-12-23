import { describe, expect, it } from 'vitest'
import { DCL_MODAL_SIZES, dclModalLayout, type DclModalContent, type DclModalSizes } from '../../runtime-modules/pure/dclModalLayout'
import { normalRecipe, recipeArt } from '../../runtime-modules/pure/uiTheme'
import { propSpots, SHIELD, shapeBox, shapedSizes, shieldLayout, windowKind } from '../../runtime-modules/pure/windowShape'

const { desktop, phone } = DCL_MODAL_SIZES
const content = (over: Partial<DclModalContent> = {}): DclModalContent =>
  ({ title: 'Welcome', description: 'Find the five chests.', imageAspect: 0, buttons: 1, divider: false, closeButton: true, maxLines: 10, ...over })
const lay = (over: Partial<DclModalContent> = {}) => (width: number, sizes: DclModalSizes) => dclModalLayout(content(over), width, sizes)
const rims = (window: string) => recipeArt(normalRecipe({ drawing: '0badc0de', window })).rims

describe("a drawn style's window shapes", () => {
  it('hang a sign from its title, and put only a short message on a shield', () => {
    const message = { title: true, image: false, message: true }
    expect(windowKind(undefined, message)).toBe('Frame')
    expect(windowKind('Scroll', { ...message, title: false })).toBe('Scroll')
    expect(windowKind('Sign', message)).toBe('Sign')
    expect(windowKind('Sign', { ...message, title: false })).toBe('Frame')
    expect(windowKind('Shield', message)).toBe('Shield')
    expect(windowKind('Shield', { ...message, message: false })).toBe('Frame')
    expect(windowKind('Shield', { ...message, image: true })).toBe('Frame')
  })

  it("keep a shield's proportions and its text inside them", () => {
    const layout = shieldLayout(desktop, [240], 440, 680, lay())
    expect(layout).not.toBeNull()
    if (layout === null) return
    expect(layout.height).toBe(Math.round(layout.width * SHIELD.height / SHIELD.width))
    const { sizes } = layout
    expect(sizes.side).toBe(Math.round(layout.width * SHIELD.safe.side))
    expect(sizes.top).toBeGreaterThanOrEqual(Math.round(layout.height * SHIELD.safe.top))
    expect(sizes.foot).toBeGreaterThanOrEqual(Math.round(layout.height * SHIELD.safe.foot))
  })

  it('leave the shield for a plain window when a message does not fit whole', () => {
    expect(shieldLayout(desktop, [240], 440, 680, lay({ description: 'Collect every coin before time runs out. '.repeat(20) }))).toBeNull()
    expect(shieldLayout(desktop, [120, 120, 120], 440, 680, lay({ buttons: 3 }))).toBeNull()
    expect(shieldLayout(desktop, [400, 400], 440, 680, lay({ buttons: 2 }))).toBeNull()
    expect(shieldLayout({ ...desktop, maxHeight: 300 }, [240], 440, 680, lay())).toBeNull()
  })

  it("keep a scroll's content between its rollers, and a sign's under its board", () => {
    for (const [sizes, onPhone] of [[desktop, false], [phone, true]] as const) {
      const scroll = dclModalLayout(content(), 560, shapedSizes('Scroll', sizes, rims('Scroll'), onPhone, 1))
      const paper = shapeBox('Scroll', scroll, onPhone)
      expect(scroll.sizes.top).toBeGreaterThan(paper.roller)
      expect(scroll.sizes.foot).toBeGreaterThan(paper.roller)
      const sign = dclModalLayout(content(), 560, shapedSizes('Sign', sizes, rims('Sign'), onPhone, 1))
      const board = shapeBox('Sign', sign, onPhone)
      expect(board.panel.top).toBeGreaterThan((sign.sizes.top ?? 0) + sign.title)
      expect(board.panel.top).toBeLessThan(sign.height)
    }
  })

  it('stand the objects past both lower corners, alike', () => {
    for (const kind of ['Frame', 'Scroll', 'Sign', 'Shield'] as const) {
      const box = shapeBox(kind, dclModalLayout(content(), 560, desktop), false)
      const [left, right] = propSpots(box, 560, 400, 108)
      expect(left.left).toBeLessThan(0)
      expect(right.left + 108).toBe(560 - left.left)
      expect(left.top).toBe(right.top)
    }
  })
})
