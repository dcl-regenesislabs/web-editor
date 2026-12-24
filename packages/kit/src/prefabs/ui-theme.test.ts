import { describe, expect, it } from 'vitest'
import { createUiTheme, defaultRecipe, normalRecipe, recipeArt, recipeId, styleArt, styledSize, stylePieces, themeColorBinding, uiStyle, uiStylePicture, uiStylePictures,
  UI_STYLE_DIR, type UiColor } from '../../runtime-modules/pure/uiTheme'
import { fontScale } from '../../runtime-modules/pure/uiFonts'
import { dclColor, dclPalette } from '../../runtime-modules/pure/dclUi'

// WCAG 2.x relative luminance, independent of the module under test.
const channel = (v: number) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
const luminance = (c: UiColor) => 0.2126 * channel(c.r) + 0.7152 * channel(c.g) + 0.0722 * channel(c.b)
const contrast = (a: UiColor, b: UiColor) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05)

describe('scene UI theme', () => {
  it.each(['Dark', 'Light'] as const)('keeps button and small accent text readable in %s mode', (mode) => {
    for (const accent of ['#FF2D55', '#FFC459', '#000000', '#FFFFFF', '#777777', '#00FF00', '#0000FF']) {
      const t = createUiTheme(accent, mode)
      expect(contrast(t.accent, t.onAccent), accent).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t.accentHover, t.onAccent), accent).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t.accentText, t.panel), accent).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t.accentText, t.tint), accent).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t.muted, t.panel), accent).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('derives the entire accent palette from one color and has a valid fallback', () => {
    const rose = createUiTheme('#FF2D55')
    const mint = createUiTheme('#59E0AC')
    expect(mint.accent).not.toEqual(rose.accent)
    expect(mint.tint).not.toEqual(rose.tint)
    expect(mint.accentText).not.toEqual(rose.accentText)
    expect(mint.panel).toEqual(rose.panel)
    expect(createUiTheme('broken')).toEqual(rose)
  })
})

it('keeps distinct semantic roles for colors that currently look identical', () => {
  const theme = createUiTheme('#FFFFFF', 'Dark', '#00FF00')
  expect(theme.accent).toEqual(theme.accentText)
  expect(themeColorBinding(theme.accent)).toEqual({ token: 'accent', fallbackAccent: '#00FF00' })
  expect(themeColorBinding(theme.accentText)?.token).toBe('accentText')
  expect(themeColorBinding({ ...theme.accent })).toBeUndefined()
})

describe('the look with no UI Theme placed', () => {
  it('is the purple DclModal draws, so a HUD and a window match', () => {
    const brand = createUiTheme('#FF2D55', 'Brand')
    const same = (a: UiColor, b: UiColor) => { for (const c of ['r', 'g', 'b'] as const) expect(a[c]).toBeCloseTo(b[c], 3) }
    same(brand.panel, dclColor.bg.surfaceBrand)
    same(brand.text, dclColor.text.primary)
    same(brand.muted, dclColor.text.secondaryOnBrand)
    same(brand.accent, dclPalette.primary.primary)
    same(brand.onAccent, dclPalette.neutrals.white)
  })
  it('keeps text, muted text and accent text readable on the purple', () => {
    for (const accent of ['#FF2D55', '#FFC459', '#000000', '#FFFFFF', '#00FF00', '#0000FF']) {
      const t = createUiTheme(accent, 'Brand')
      for (const background of [t.panel, t.surface, t.hover, t.tint]) expect(contrast(t.text, background), accent).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t.muted, t.panel), accent).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t.accentText, t.panel), accent).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t.success, t.panel), accent).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t.danger, t.panel), accent).toBeGreaterThanOrEqual(4.5)
      expect(contrast(t.accent, t.onAccent), accent).toBeGreaterThanOrEqual(3)
    }
  })
})

describe('styles', () => {
  it.each(['Racing', 'Fantasy', 'Arcade', 'Cozy', 'Sci-Fi'] as const)('%s keeps every text readable and brings its own shape', (style) => {
    const t = createUiTheme('#FF2D55', 'Dark', '#FF2D55', style)
    for (const [name, color] of [['text', t.text], ['muted', t.muted], ['accentText', t.accentText]] as const) {
      expect(contrast(color, t.panel), name).toBeGreaterThanOrEqual(4.5)
      expect(contrast(color, t.surface), name).toBeGreaterThanOrEqual(3)
    }
    expect(contrast(t.accent, t.onAccent)).toBeGreaterThanOrEqual(4.5)
    // its own colours, whatever accent and appearance the inspector still holds
    expect(createUiTheme('#00FF00', 'Light', '#00FF00', style).panel).toEqual(t.panel)
    expect(t.radius).toBe(Math.round(12 * t.corner))
    expect(t.speed).toBeGreaterThan(0)
  })

  it('makes Decentraland the brand look, Custom the accent of the inspector, and reads anything else as Custom', () => {
    const { art, ...brand } = createUiTheme('#59E0AC', 'Light', '#59E0AC', 'Decentraland')
    expect(brand).toEqual({ ...createUiTheme('#FF2D55', 'Brand', '#59E0AC'), art: undefined })
    expect(art?.name).toBe('decentraland')
    expect(createUiTheme('#59E0AC', 'Light').art).toBeUndefined()
    expect(createUiTheme('#59E0AC', 'Light', '#59E0AC', 'Custom')).toEqual(createUiTheme('#59E0AC', 'Light'))
    expect(createUiTheme('#59E0AC', 'Dark')).toMatchObject({ corner: 1, outline: 0, speed: 1, radius: 12 })
    expect(uiStyle('Arcade')).toBe('Arcade')
    expect(uiStyle(undefined)).toBe('Custom')
    expect(uiStyle('Steampunk')).toBe('Custom')
  })

  it('gives every style but Custom its own pictures and fonts', () => {
    const arts = (['Decentraland', 'Racing', 'Fantasy', 'Arcade', 'Cozy', 'Sci-Fi'] as const).map((style) => createUiTheme('#FF2D55', 'Dark', '#FF2D55', style).art)
    expect(new Set(arts.map((art) => art?.name)).size).toBe(6)
    expect(new Set(arts.map((art) => art?.fonts.title.src)).size).toBe(6)
    for (const art of arts) {
      expect(art).toBeDefined()
      if (art === undefined) continue
      expect(uiStylePicture(art, 'frame')).toBe(`${UI_STYLE_DIR}/${art.name}-frame.png`)
      // the kit measures in its sans-serif: a scale over 1 (a narrow face set bigger) would be measured wider than it draws
      for (const font of Object.values(art.fonts)) expect(font.scale).toBeLessThanOrEqual(1)
    }
    // measured and drawn at one size, the font's scale folded in, so a face that does not load still fits its box
    expect(styledSize(20, 1.5, { src: 'Cinzel', scale: 0.8 }, false)).toBe(24)
    expect(styledSize(20, 1.5, { src: 'Cinzel', scale: 1 }, true)).toBe(24)
    expect(uiStylePictures().filter((path) => path.endsWith('-title.png'))).toEqual([`${UI_STYLE_DIR}/fantasy-title.png`])
  })

  it('looks different per style', () => {
    const looks = (['Racing', 'Fantasy', 'Arcade', 'Cozy', 'Sci-Fi'] as const).map((style) => createUiTheme('#FF2D55', 'Dark', '#FF2D55', style))
    expect(new Set(looks.map((t) => JSON.stringify([t.panel, t.accent, t.corner]))).size).toBe(5)
  })

  it('draws Cozy light, whatever appearance the inspector holds', () => {
    const cozy = createUiTheme('#FF2D55', 'Dark', '#FF2D55', 'Cozy')
    expect(contrast(cozy.panel, { r: 1, g: 1, b: 1, a: 1 })).toBeLessThan(1.2)
    expect(contrast(cozy.text, cozy.panel)).toBeGreaterThanOrEqual(7)
    expect(uiStyle('Sci-Fi')).toBe('Sci-Fi')
  })
})

describe('an Own style', () => {
  const christmas = { shape: 'Cozy', panel: '#FFF8F0', button: '#C62828', rim: '#2E7D32', text: '#8B1A1A',
    titleFont: 'Mountains of Christmas', bodyFont: 'Nunito', heading: 'Ribbon' }

  it('keeps a recipe in range: a shape, colours, family names and a heading of its own or the shape\'s', () => {
    expect(normalRecipe(christmas)).toEqual({ ...christmas, shape: 'Cozy' })
    expect(normalRecipe(undefined)).toEqual(defaultRecipe())
    // a face of outlines or stripes stays on the titles
    expect(recipeArt(normalRecipe({ ...christmas, titleFont: 'Monoton' })).fonts.button.src).toBe(recipeArt(normalRecipe(christmas)).fonts.body.src)
    expect(recipeArt(normalRecipe(christmas)).fonts.button.src).toBe('Mountains of Christmas')
    const broken = normalRecipe({ shape: 'Steampunk', panel: 'red', button: '#12', rim: 7, text: '#ZZZZZZ', titleFont: '<script>', bodyFont: '', heading: 'Huge' })
    expect(broken).toEqual(defaultRecipe('Cozy'))
    expect(normalRecipe({ shape: 'Sci-Fi' })).toEqual(defaultRecipe('Sci-Fi'))
    expect(normalRecipe({ ...christmas, titleFont: '  Mountains   of Christmas ' }).titleFont).toBe('Mountains of Christmas')
  })

  it('pushes a title that does not read on its panel toward black or white', () => {
    const pale = normalRecipe({ ...christmas, text: '#FFF0E8' })
    expect(pale.text).not.toBe('#FFF0E8')
    expect(createUiTheme('#000000', 'Dark', '#000000', 'Own', pale).text).toEqual(createUiTheme('#000000', 'Dark', '#000000', 'Own', pale).text)
    const lum = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).reduce((a, b) => a + b, 0)
    expect(lum(pale.text)).toBeLessThan(lum('#FFF0E8'))
  })

  it('names its pictures by the recipe, and draws the shape in its colours and fonts', () => {
    const recipe = normalRecipe(christmas)
    expect(recipeId(recipe)).toMatch(/^[0-9a-f]{8}$/)
    expect(recipeId(recipe)).toBe(recipeId(normalRecipe(christmas)))
    expect(recipeId(normalRecipe({ ...christmas, panel: '#FFFFFF' }))).not.toBe(recipeId(recipe))
    const art = recipeArt(recipe)
    expect(art.name).toBe(`own-${recipeId(recipe)}`)
    expect(art.heading).toBe('ribbon')
    expect(art.fonts.title).toEqual({ src: 'Mountains of Christmas', scale: fontScale('Mountains of Christmas') })
    expect(art.fonts.body.scale).toBeLessThanOrEqual(1)
    // dark red on a red ribbon does not read: the title goes white there, and keeps its colour with a plain rule
    expect(art.title.text).toBe('#FFFFFF')
    expect(recipeArt(normalRecipe({ ...christmas, heading: 'Rule' })).title.text).toBe('#8B1A1A')
    expect(stylePieces(art)).toEqual(['frame', 'button', 'secondary', 'chip', 'close', 'title'])
    expect(stylePieces(recipeArt(normalRecipe({ ...christmas, heading: 'As the shape' })))).not.toContain('title')
    expect(stylePieces(recipeArt(normalRecipe({ shape: 'Fantasy' })))).toContain('ornament')
    expect(styleArt('Own', recipe)).toEqual(art)
    // Fantasy's body text has a shadow: black on its dark wood, light on a parchment panel
    expect(recipeArt(normalRecipe({ shape: 'Fantasy' })).body.shadow).toBe('#000000')
    expect(recipeArt(normalRecipe({ shape: 'Fantasy', panel: '#F3E3C0', text: '#3A2210' })).body.shadow).toBe('#FFFFFF')
    expect(uiStylePictures().some((path) => path.includes('/own-'))).toBe(false)
  })

  it('draws with a drawn style\'s pictures when it names one, and with the shape\'s when the name is not an id', () => {
    const art = recipeArt(normalRecipe({ ...christmas, drawing: '0badc0de' }))
    expect(uiStylePicture(art, 'emblem')).toBe('assets/images/ui-styles/drawn-0badc0de-emblem.png')
    expect(stylePieces(art)).toEqual(['frame', 'button', 'secondary', 'chip', 'close', 'title', 'emblem'])
    expect(recipeArt(normalRecipe({ ...christmas, button: '#F08010', drawing: '0badc0de' })).button.text).toBe('#111111')
    const shaped = normalRecipe({ ...christmas, drawing: '0badc0de', window: 'Scroll' })
    expect(shaped.window).toBe('Scroll')
    expect(shaped).not.toHaveProperty('hud')
    expect(normalRecipe({ ...christmas, drawing: '0badc0de', hud: true }).hud).toBe(true)
    expect(normalRecipe({ ...christmas, hud: true })).not.toHaveProperty('hud')
    expect(normalRecipe({ ...christmas, drawing: '0badc0de', hud: true, shapes: true }).shapes).toBe(true)
    expect(normalRecipe({ ...christmas, drawing: '0badc0de', shapes: true })).not.toHaveProperty('shapes')
    expect(stylePieces(recipeArt(shaped))).toEqual(expect.arrayContaining(['roller', 'left', 'right']))
    // one drawn before there were shapes asks for none of their pictures, and a baked one has no shape
    expect(stylePieces(art)).not.toContain('left')
    expect(normalRecipe({ ...christmas, drawing: '0badc0de', window: 'Star' })).not.toHaveProperty('window')
    expect(normalRecipe({ ...christmas, window: 'Scroll' })).not.toHaveProperty('window')
    for (const drawing of ['', '../../x', 7]) expect(normalRecipe({ ...christmas, drawing })).toEqual(normalRecipe(christmas))
  })

  it('takes its look from the recipe and its pace from the shape', () => {
    const theme = createUiTheme('#000000', 'Dark', '#000000', 'Own', normalRecipe(christmas))
    const cozy = createUiTheme('#000000', 'Dark', '#000000', 'Cozy')
    expect(theme.accent).toEqual(createUiTheme('#C62828').accent)
    expect(theme.corner).toBe(cozy.corner)
    expect(theme.speed).toBe(cozy.speed)
    expect(uiStyle('Own')).toBe('Own')
    const night = createUiTheme('#000000', 'Dark', '#000000', 'Own', normalRecipe({ ...christmas, panel: '#10202A', text: '#FFFFFF' }))
    expect(night.danger).not.toEqual(theme.danger)
  })
})
