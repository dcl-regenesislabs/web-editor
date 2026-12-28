import { describe, expect, it } from 'vitest'
import { fitLabel, fitLine, lineRoom } from '../runtime-modules/pure/textFit'
import { PICTURE, panelRoom, ribbonRoom, ribbonText } from '../runtime-modules/pure/styleRoom'
import { fontRatio, fontScale } from '../runtime-modules/pure/uiFonts'
import type { StyleFont, StyleRims } from '../runtime-modules/pure/uiTheme'

const FONTS: Array<StyleFont | undefined> = [undefined, ...['Cinzel Decorative', 'Press Start 2P', 'Bangers', 'Orbitron', 'A Font Nobody Measured'].map((src) => ({ src, scale: fontScale(src) }))]
const TEXTS = ['Go', 'Volver al inicio', 'Espada legendaria del dragón', 'WWWWMMMMWWWWMMMM#1234', 'Comenzar la partida ahora mismo']

describe('a line kept inside its box', () => {
  it('never runs past the width it is given, in any font', () => {
    for (const font of FONTS) for (const text of TEXTS) for (const width of [90, 160, 320]) {
      const line = fitLine(text, 24, width, 16, { font })
      expect(lineRoom(line.text, line.size, { font })).toBeLessThanOrEqual(width)
      const label = fitLabel(text, 24, width, 56, 14, { font })
      expect(lineRoom(label.text, label.size, { font })).toBeLessThanOrEqual(width)
    }
  })

  it('leaves text that fits as it is, and shrinks before it cuts', () => {
    expect(fitLine('Empezar', 20, 300, 14)).toEqual({ text: 'Empezar', size: 20 })
    const tight = lineRoom('Empezar', 20) - 6
    expect(fitLine('Empezar', 20, tight, 14).text).toBe('Empezar')
    expect(fitLine('Empezar', 20, tight, 14).size).toBeLessThan(20)
    expect(fitLine('Espada legendaria', 20, 90, 16).text.endsWith('…')).toBe(true)
  })

  it('balances two lines and keeps an explicit break', () => {
    expect(fitLabel('Round best: 4 in a row', 56, 285, 110, 16).text).toBe('Round best:\n4 in a row')
    expect(fitLabel('First\nSecond label', 56, 430, 110, 16).text).toBe('First\nSecond label')
  })

  it('never cuts a digit off a number', () => {
    for (const text of ['12:34', '1250000', '38 / 120', '+2500']) expect(fitLine(text, 40, 70, 30).text).toBe(text)
  })

  it('breaks a button label of several words in two before it cuts it', () => {
    const { text } = fitLabel('Volver al inicio', 24, 110, 64, 14)
    expect(text).toContain('\n')
    expect(text).not.toContain('…')
  })
})

describe('the room a painted border takes', () => {
  const rims: StyleRims = { side: 45, top: 58, foot: 56, chip: 27, button: 26, tail: 92, drop: 0.09 }

  it('keeps the content whole between the borders, at every screen scale', () => {
    for (const scale of [0.6, 1, 2]) for (const content of [40, 118, 300]) {
      const room = panelRoom(rims, 340, content, 12, scale)
      expect(room.height).toBe(content + room.top + room.foot)
      if (room.piece === 'frame') expect(room.top).toBeGreaterThanOrEqual(Math.floor(rims.top * Math.min(1 / scale, room.height / PICTURE.frame.height)))
    }
  })

  it('makes a ribbon wide enough for its title', () => {
    for (const scale of [0.6, 1, 2]) for (const text of [80, 300, 600]) {
      expect(ribbonText(rims, ribbonRoom(rims, text, 60, scale).width, scale)).toBeGreaterThanOrEqual(text - 1)
    }
  })
})

it('sets a wide font smaller, and takes one it never measured for a wide one', () => {
  expect(fontScale('Press Start 2P')).toBeLessThan(0.65)
  expect(fontRatio('A Font Nobody Measured')).toBeGreaterThan(1.3)
})
