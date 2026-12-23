import { describe, expect, it } from 'vitest'
import { sansFits, sansMeasured, sansTextWidth, textWidth } from '../runtime-modules/pure/dclModalLayout'
import { HUD_CHIP_MIN_WIDTH, hudChipWidth } from '../runtime-modules/pure/hudChip'
import { LABEL_SIDES } from '../runtime-modules/pure/textFit'
import { KICK } from '../runtime-modules/pure/uiMotion'
import { fontWidth } from '../runtime-modules/pure/uiTheme'

// uiSizes('hud') and the icon a chip of that size holds (hudChipHeight() less its padding), and HUD_COLUMN_WIDTH
const DEVICES = {
  desktop: { size: { text: 24, small: 16, pad: 10, gap: 10 }, icon: 43 },
  phone: { size: { text: 28, small: 20, pad: 8, gap: 8 }, icon: 48 }
}
const COLUMN = 340

describe('a HUD chip', () => {
  it.each(Object.entries(DEVICES))('gives a short label its whole width, so "Treasure" stays on one line (%s)', (_device, { size, icon }) => {
    const fit = hudChipWidth({ label: 'Treasure', value: '0', icon: true }, size, icon, COLUMN)
    expect(fit.label).toBe(sansTextWidth('Treasure', size.small) + LABEL_SIDES)
    expect(fit.width).toBeGreaterThanOrEqual(3 * size.pad + icon + 2 * size.gap + fit.label + Math.ceil(size.text * 0.6 * KICK.peak))
  })

  // the widest of common labels and values in each bold font, against the built-in faces' widths (measured in Chrome)
  it.each([
    ['Cinzel Decorative', 0.8, 1.31, 1.1], ['Cinzel', 0.85, 1.19, 1.07], ['Orbitron', 0.78, 1.37, 1.38], ['Montserrat', 0.88, 1.19, 1.1], ['Fredoka', 0.95, 1.03, 0.9]
  ])('keeps a label off its value in %s', (src, scale, label, value) => {
    const wide = fontWidth({ src, scale })
    expect(wide).toBeGreaterThanOrEqual(label)
    expect(wide).toBeGreaterThanOrEqual(value)
    const { size, icon } = DEVICES.desktop
    const fit = hudChipWidth({ label: 'Caramelos', value: '60', icon: true }, size, icon, COLUMN, { label: wide, value: wide })
    expect(fit.oneLine).toBe(true)
    expect(fit.label).toBeGreaterThanOrEqual(sansTextWidth('Caramelos', size.small) * label)
  })

  it('stays as wide as it always was with neither label nor icon', () => {
    for (const { size, icon } of Object.values(DEVICES)) {
      expect(hudChipWidth({ value: '42', icon: false }, size, icon, COLUMN)).toEqual({ width: HUD_CHIP_MIN_WIDTH, label: 0, value: HUD_CHIP_MIN_WIDTH - 3 * size.pad, oneLine: true, valueFits: true })
    }
  })

  it('stops at its column, where a long label keeps what is left and wraps', () => {
    const { size, icon } = DEVICES.phone
    const label = 'Ingredients left to deliver'
    const fit = hudChipWidth({ label, value: '3', icon: true }, size, icon, COLUMN)
    expect(fit.width).toBe(COLUMN)
    expect(fit.label).toBeLessThan(sansTextWidth(label, size.small))
    expect(fit.label).toBe(COLUMN - (3 * size.pad + icon + 2 * size.gap + Math.ceil(size.text * 0.6 * KICK.peak) + LABEL_SIDES))
    expect(fit.oneLine).toBe(false)
  })

  it.each(Object.entries(DEVICES))('draws a label and value that fit on one line (%s)', (_device, { size, icon }) => {
    const fit = hudChipWidth({ label: 'Monedas', value: '3/10', icon: true }, size, icon, COLUMN)
    expect(fit.oneLine).toBe(true)
    expect(fit.valueFits).toBe(true)
  })

  it('holds a label exactly at the column, and wraps it one pixel past', () => {
    const { size, icon } = DEVICES.phone
    // the value keeps room for the size it kicks to
    const rest = 3 * size.pad + icon + 2 * size.gap + Math.ceil(size.text * 0.6 * KICK.peak) + LABEL_SIDES
    const label = 'Monedas'
    const exact = rest + sansTextWidth(label, size.small) + LABEL_SIDES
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

  it.each(Object.entries(DEVICES))('stacks a themed counter when its label would wrap letter by letter (%s)', (_device, { size, icon }) => {
    const wide = { label: fontWidth({ src: 'Cinzel', scale: 0.85 }), value: fontWidth({ src: 'Cinzel Decorative', scale: 0.8 }) }
    const chip = { label: 'Notes', value: '0 / 3', icon: false }
    const fit = hudChipWidth(chip, size, icon, 180, wide)
    expect(fit).toMatchObject({ width: 180, stacked: true, oneLine: true, valueFits: true })
    expect(fit.label).toBeGreaterThanOrEqual(sansTextWidth('Notes', size.small * wide.label))
    expect(hudChipWidth(chip, size, icon, COLUMN, wide)).not.toHaveProperty('stacked')
  })

  it('reserves the full width of a phone lap timer under its label', () => {
    const { size, icon } = DEVICES.phone
    const chip = { label: 'TIME', value: '0:22.622', icon: false }
    const wide = { label: 1.2, value: fontWidth({ src: 'Orbitron', scale: 0.78 }) }
    const fit = hudChipWidth(chip, size, icon, 270, wide)
    expect(fit).toMatchObject({ stacked: true, label: 270 - 3 * size.pad, value: 270 - 3 * size.pad, oneLine: true, valueFits: true })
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
