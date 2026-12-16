import { describe, expect, it } from 'vitest'
import { textWidth } from '../runtime-modules/pure/dclModalLayout'
import { HUD_CHIP_MIN_WIDTH, hudChipWidth } from '../runtime-modules/pure/hudChip'

// uiSizes('hud') and the icon a chip of that size holds (hudChipHeight() less its padding), and HUD_COLUMN_WIDTH
const DEVICES = {
  desktop: { size: { text: 24, small: 16, pad: 10, gap: 10 }, icon: 43 },
  phone: { size: { text: 28, small: 20, pad: 8, gap: 8 }, icon: 48 }
}
const COLUMN = 340

describe('a HUD chip', () => {
  it.each(Object.entries(DEVICES))('gives a short label its whole width, so "Treasure" stays on one line (%s)', (_device, { size, icon }) => {
    const fit = hudChipWidth({ label: 'Treasure', value: '0', icon: true }, size, icon, COLUMN)
    expect(fit.label).toBeGreaterThanOrEqual(textWidth('Treasure', size.small))
    expect(fit.width).toBeGreaterThanOrEqual(3 * size.pad + icon + 2 * size.gap + fit.label + Math.ceil(size.text * 0.6))
  })

  it.each(Object.entries(DEVICES))('uses spare space for a short progress label beside a fraction (%s)', (_device, { size, icon }) => {
    const fit = hudChipWidth({ label: 'Done', value: '0/2', icon: false }, size, icon, COLUMN)
    expect(fit.width).toBe(HUD_CHIP_MIN_WIDTH)
    expect(fit.label).toBeGreaterThan(textWidth('Done', size.small))
    expect(fit.label + Math.ceil(3 * size.text * 0.6) + size.gap + 3 * size.pad).toBeLessThanOrEqual(fit.width)
  })

  it('stays as wide as it always was with neither label nor icon', () => {
    for (const { size, icon } of Object.values(DEVICES)) {
      expect(hudChipWidth({ value: '42', icon: false }, size, icon, COLUMN)).toEqual({ width: HUD_CHIP_MIN_WIDTH, label: 0 })
    }
  })

  it('stops at its column, where a long label keeps what is left and wraps', () => {
    const { size, icon } = DEVICES.phone
    const label = 'Ingredients left to deliver'
    const fit = hudChipWidth({ label, value: '3', icon: true }, size, icon, COLUMN)
    expect(fit.width).toBe(COLUMN)
    expect(fit.label).toBeLessThan(textWidth(label, size.small))
    expect(fit.label).toBe(COLUMN - (3 * size.pad + icon + 2 * size.gap + Math.ceil(size.text * 0.6)))
  })
})
