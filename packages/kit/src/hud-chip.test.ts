import { describe, expect, it } from 'vitest'
import { BODY_LINE, labelHeight, sansFits, sansMeasured, sansTextWidth, textWidth } from '../runtime-modules/pure/dclModalLayout'
import { HUD_CHIP_MIN_WIDTH, hudChipWidth, hudTextLayout } from '../runtime-modules/pure/hudChip'

// uiSizes('hud') and the icon a chip of that size holds (hudChipHeight() less its padding), and HUD_COLUMN_WIDTH
const DEVICES = {
  desktop: { size: { text: 24, small: 16, pad: 10, gap: 10 }, icon: 43 },
  phone: { size: { text: 28, small: 20, pad: 8, gap: 8 }, icon: 48 }
}
const COLUMN = 340

describe('compact HUD text', () => {
  const { size } = DEVICES.phone
  const inner = COLUMN - 2 * size.pad

  it('sizes the phone panel for both lines of a wrapped objective', () => {
    const text = 'Follow the faint chimes and tap what sings'
    expect(hudTextLayout(text, size, inner)).toEqual({ height: labelHeight(2, size.small, BODY_LINE) + size.pad, nowrap: false })
    expect(hudTextLayout('Find a song', size, inner)).toEqual({ height: labelHeight(1, size.small, BODY_LINE) + size.pad, nowrap: true })
  })

  it('respects forced line breaks and narrow status panels', () => {
    const height = labelHeight(2, size.small, BODY_LINE) + size.pad
    expect(hudTextLayout('Pick up\nMove on', size, inner).height).toBe(height)
    expect(hudTextLayout('Waiting for the next passenger', size, 260 - 2.5 * size.pad).height).toBe(height)
    expect(hudTextLayout('W'.repeat(20), size, inner).height).toBeGreaterThanOrEqual(height)
  })
})

describe('a HUD chip', () => {
  it.each(Object.entries(DEVICES))('gives a short label its whole width, so "Treasure" stays on one line (%s)', (_device, { size, icon }) => {
    const fit = hudChipWidth({ label: 'Treasure', value: '0', icon: true }, size, icon, COLUMN)
    expect(fit.label).toBe(sansTextWidth('Treasure', size.small))
    expect(fit.width).toBeGreaterThanOrEqual(3 * size.pad + icon + 2 * size.gap + fit.label + Math.ceil(size.text * 0.6))
  })

  it('stays as wide as it always was with neither label nor icon', () => {
    for (const { size, icon } of Object.values(DEVICES)) {
      expect(hudChipWidth({ value: '42', icon: false }, size, icon, COLUMN)).toEqual({ width: HUD_CHIP_MIN_WIDTH, label: 0, oneLine: true, valueFits: true })
    }
  })

  it('stops at its column, where a long label keeps what is left and wraps', () => {
    const { size, icon } = DEVICES.phone
    const label = 'Ingredients left to deliver'
    const fit = hudChipWidth({ label, value: '3', icon: true }, size, icon, COLUMN)
    expect(fit.width).toBe(COLUMN)
    expect(fit.label).toBeLessThan(sansTextWidth(label, size.small))
    expect(fit.label).toBe(COLUMN - (3 * size.pad + icon + 2 * size.gap + Math.ceil(size.text * 0.6)))
    expect(fit.oneLine).toBe(false)
  })

  it.each(Object.entries(DEVICES))('draws a label and value that fit on one line (%s)', (_device, { size, icon }) => {
    const fit = hudChipWidth({ label: 'Monedas', value: '3/10', icon: true }, size, icon, COLUMN)
    expect(fit.oneLine).toBe(true)
    expect(fit.valueFits).toBe(true)
  })

  it('holds a label exactly at the column, and wraps it one pixel past', () => {
    const { size, icon } = DEVICES.phone
    const rest = 3 * size.pad + icon + 2 * size.gap + Math.ceil(size.text * 0.6)
    const label = 'Monedas'
    const exact = rest + sansTextWidth(label, size.small)
    expect(hudChipWidth({ label, value: '3', icon: true }, size, icon, exact).oneLine).toBe(true)
    expect(hudChipWidth({ label, value: '3', icon: true }, size, icon, exact - 1).oneLine).toBe(false)
  })

  it.each(['Монеты', 'Время', 'Χρόνος', '漢字'])('keeps wrapping a label the font table does not measure: %s', (label) => {
    const { size, icon } = DEVICES.phone
    expect(hudChipWidth({ label, value: '3', icon: true }, size, icon, COLUMN).oneLine).toBe(false)
  })

  it('keeps wrapping a value outside the monospace table', () => {
    const { size, icon } = DEVICES.phone
    expect(hudChipWidth({ label: 'Score', value: '3★', icon: true }, size, icon, COLUMN).valueFits).toBe(false)
    expect(hudChipWidth({ label: 'Score', value: '3/10 · 0:12', icon: true }, size, icon, COLUMN).valueFits).toBe(true)
  })

  it('measures against a chip narrower than its column', () => {
    const { size, icon } = DEVICES.phone
    const fit = hudChipWidth({ label: 'Monedas', value: '3/10', icon: true }, size, icon, 200)
    expect(fit.width).toBe(200)
    expect(fit.oneLine).toBe(false)
  })

  it('lets a value too long for the column wrap', () => {
    const { size, icon } = DEVICES.phone
    const fit = hudChipWidth({ label: 'Score', value: '1'.repeat(30), icon: true }, size, icon, COLUMN)
    expect(fit.valueFits).toBe(false)
    expect(fit.label).toBe(0)
  })
})

describe('the width of a line of sans-serif text', () => {
  // Noto Sans Regular advances in thousandths of an em, summed with fontTools: the words generated games cut
  it.each([['Monedas', 4349], ['Tiempo', 3533], ['MENU', 2954], ['Récord', 3299]])('is "%s" at the font\'s own width', (word, thousandths) => {
    expect(sansTextWidth(word, 20)).toBe(Math.max(textWidth(word, 20), Math.ceil(thousandths * 20 / 1000)))
  })

  it('is the average estimate for narrow words and scripts the table lacks', () => {
    for (const text of ['Vidas', 'iiiiii', 'Ingredientes por entregar hoy', '漢字', '']) {
      expect(sansTextWidth(text, 16)).toBe(textWidth(text, 16))
    }
  })
})

describe('a line measured to fit', () => {
  it('holds only text the table measures, within its width', () => {
    expect(sansMeasured('Récord 0:54')).toBe(true)
    expect(sansMeasured('Время')).toBe(false)
    expect(sansMeasured('a\u0085b')).toBe(false)
    const width = sansTextWidth('Juntá las 10 monedas', 16)
    expect(sansFits('Juntá las 10 monedas', 16, width)).toBe(true)
    expect(sansFits('Juntá las 10 monedas', 16, width - 1)).toBe(false)
    expect(sansFits('Время', 16, 1000)).toBe(false)
  })
})
