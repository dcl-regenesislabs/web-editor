import { describe, expect, it } from 'vitest'
import { BODY_LINE, DCL_MODAL_SIZES, DCL_MODAL_WIDTHS, LABEL_SPACE, dclModalLayout, fitText, labelHeight, sansTextWidth, textWidth, toastWidth, wrapText, type DclModalContent } from '../../runtime-modules/pure/dclModalLayout'

const content = (over: Partial<DclModalContent> = {}): DclModalContent =>
  ({ title: 'Leave this scene?', description: 'You will return to Genesis Plaza.', imageAspect: 0, buttons: 2, divider: false, closeButton: true, maxLines: 10, ...over })

describe("dcl-one's Modal measured for React-ECS", () => {
  it('lays out a message as the design does on a desktop', () => {
    const { desktop } = DCL_MODAL_SIZES
    const layout = dclModalLayout(content(), 560, desktop)
    expect(layout.inner).toBe(560 - 2 * 32)
    expect(layout.buttonWidths).toEqual([(layout.inner - 12) / 2, (layout.inner - 12) / 2])
    expect(layout.height).toBe(2 * 32 + layout.text + 48 + 56)
    // one action sits in the middle at a fixed width, on a sideways phone too
    expect(dclModalLayout(content({ buttons: 1 }), 560, desktop).buttonWidths).toEqual([240])
    expect(dclModalLayout(content({ buttons: 1 }), 600, DCL_MODAL_SIZES.phone).buttonWidths).toEqual([280])
  })

  it('gives a one-line text the room the explorer keeps around a label, so its line is not cut', () => {
    const { desktop } = DCL_MODAL_SIZES
    const layout = dclModalLayout(content({ description: 'Go!' }), 440, desktop)
    expect(layout.description).toBeGreaterThanOrEqual(desktop.body * BODY_LINE + LABEL_SPACE)
  })

  it('gives a title in a wide font the second line it will wrap to', () => {
    const { desktop } = DCL_MODAL_SIZES
    const title = 'The Candy Kingdom Awaits'
    const width = 2 * desktop.pad + 2 * 24 + sansTextWidth(title, desktop.title) + 60
    const plain = dclModalLayout(content({ title }), width, desktop)
    const wide = dclModalLayout(content({ title, titleWide: 1.6 }), width, desktop)
    expect(plain.titleText).toBe(title)
    expect(wide.titleText.split('\n')).toHaveLength(2)
    expect(wide.title).toBeGreaterThan(plain.title)
  })

  it('grows with its text, up to the line limit', () => {
    const { desktop } = DCL_MODAL_SIZES
    const short = dclModalLayout(content(), 560, desktop)
    const long = dclModalLayout(content({ description: 'Reach the flag first. '.repeat(12) }), 560, desktop)
    const capped = dclModalLayout(content({ description: 'Reach the flag first. '.repeat(40), maxLines: 3 }), 560, desktop)
    expect(long.height).toBeGreaterThan(short.height)
    expect(capped.description).toBe(labelHeight(3, desktop.body, BODY_LINE))
    expect(dclModalLayout(content({ description: 'Line one\\nLine two' }), 560, desktop).description).toBe(labelHeight(2, desktop.body, BODY_LINE))
  })
})

describe('room for content of its own', () => {
  it('puts it between the text and the actions', () => {
    const { desktop } = DCL_MODAL_SIZES
    const plain = dclModalLayout(content(), 560, desktop)
    const withContent = dclModalLayout(content({ content: 120 }), 560, desktop)
    expect(withContent.height).toBe(plain.height + 120 + desktop.section)
  })
})

// What a sideways phone (1600 by 720) leaves a window: the explorer keeps its left edge (the chat strip to 436, its
// top buttons to 466), and the scene-ui rules ask a window for body text of 24 or more and presses 80 or more.
const PHONE = { width: 1600, height: 720, explorerEdge: 466 }
const { phone } = DCL_MODAL_SIZES
const LONG = 'Reach the flag before anyone else. Mind the gaps between the platforms, they get wider. '.repeat(6)

describe('a window on a phone', () => {
  it('meets the size rules for a window, and centres clear of the explorer\'s buttons at every size', () => {
    expect(phone.body).toBeGreaterThanOrEqual(24)
    expect(phone.button).toBeGreaterThanOrEqual(80)
    for (const { phone: width } of Object.values(DCL_MODAL_WIDTHS)) {
      // with room to see they do not touch
      expect((PHONE.width - width) / 2).toBeGreaterThanOrEqual(PHONE.explorerEdge + 20)
    }
  })

  it.each(Object.keys(DCL_MODAL_WIDTHS) as Array<keyof typeof DCL_MODAL_WIDTHS>)('fits the screen at %s, with an image and long text', (size) => {
    const width = DCL_MODAL_WIDTHS[size].phone
    const layout = dclModalLayout(content({ description: LONG, imageAspect: 9 / 16, maxLines: 6 }), width, phone)
    expect(layout.height).toBeLessThanOrEqual(phone.maxHeight)
    expect(phone.maxHeight).toBeLessThan(PHONE.height)
    // the image gave way, keeping its shape, rather than the actions
    if (layout.image > 0) expect(layout.imageWidth / layout.image).toBeCloseTo(16 / 9, 1)
    expect(layout.actions).toBe(phone.button)
  })

  it('cuts text to the lines it reserved, never drawing more than it measured', () => {
    const layout = dclModalLayout(content({ description: LONG, maxLines: 6 }), DCL_MODAL_WIDTHS.medium.phone, phone)
    const drawn = layout.descriptionText.split('\n')
    expect(layout.description).toBe(labelHeight(drawn.length, phone.body, BODY_LINE))
    expect(drawn.length).toBeLessThanOrEqual(6)
    expect(drawn[drawn.length - 1].endsWith('…')).toBe(true)
  })
})

describe('the wrap estimate', () => {
  it('breaks at words and on a typed \\n, and splits a word longer than a line', () => {
    expect(wrapText('one two\\nthree', 1000, 20)).toEqual(['one two', 'three'])
    expect(wrapText('x'.repeat(40), 200, 20).every((line) => line.length <= 17)).toBe(true)
    expect(wrapText('Score 10   ·   Best combo x1   ·   Coins earned +2', 544, 24)).toEqual(['Score 10 · Best combo x1', 'Coins earned +2'])
    expect(wrapText('one two three four five six seven eight nine ten', 300, 20).every((line) => sansTextWidth(line, 20) <= 300)).toBe(true)
    // a run of wide glyphs is cut by their advances, not by a character count
    expect(wrapText('M'.repeat(30), 544, 24).every((line) => sansTextWidth(line, 24) <= 544)).toBe(true)
    expect(wrapText('M'.repeat(30), 544, 24).join('')).toBe('M'.repeat(30))
    // a two-line title is balanced by whole words, never by cutting one that fits ("ENTRENAD / ORA RAYO")
    expect(wrapText('ENTRENADORA RAYO', 430, 44)).toEqual(['ENTRENADORA', 'RAYO'])
    expect(fitText('short', 400, 20, 3)).toEqual({ text: 'short', lines: 1 })
    expect(fitText('', 400, 20, 3)).toEqual({ text: '', lines: 0 })
  })

  it('breaks a typed \\n in a title too, as a phone and a desktop both draw it', () => {
    const layout = dclModalLayout(content({ title: 'Round over\\nYou win' }), DCL_MODAL_WIDTHS.medium.phone, phone)
    expect(layout.titleText).toBe('Round over\nYou win')
  })
})

// The top slot is HUD_COLUMN_WIDTH (340) wide: a toast drawn wider than that is cut off on a phone.
describe('the toast width', () => {
  it('fits a short message with its padding, and stops at the slot width so a long one wraps', () => {
    // a glyph of slack past the estimate, so the engine's wider letters do not wrap "+10 Coins" onto two lines
    for (const [font, pad] of [[16, 16], [22, 20]]) {
      const width = toastWidth('+10 Coins', font, pad, 340)
      expect(width).toBe(sansTextWidth('+10 Coins', font) + font + 2 * pad)
      expect(width).toBeGreaterThan(textWidth('+10 Coins', font) + 2 * pad)
      expect(width).toBeLessThan(340)
    }
    expect(toastWidth('A much longer message that cannot fit on one line', 22, 20, 340)).toBe(340)
  })
})
