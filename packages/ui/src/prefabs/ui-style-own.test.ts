import { describe, expect, it } from 'vitest'
import type { Snapshot } from '@scene/state'
import { normalRecipe, recipeId } from '../../../kit/runtime-modules/pure/uiTheme'
import { ownStylePictures, ownStylePlan } from './ui-style-own'
import { builtInPalette, recipePalette } from './ui-style-bake'

const christmas = { shape: 'Cozy', panel: '#FFF8F0', button: '#C62828', rim: '#2E7D32', text: '#8B1A1A',
  titleFont: 'Mountains of Christmas', bodyFont: 'Nunito', heading: 'Ribbon' }

function snapshot(style: string, ownStyle?: Record<string, string>): Snapshot {
  return { '512': { 'asset-packs::Script': { value: [{ path: 'custom/ui_theme/scripts/ui-theme.ts', layout: JSON.stringify({ params: {
    style: { type: 'enum', value: style }, ...(ownStyle !== undefined ? { ownStyle: { type: 'object', value: ownStyle } } : {})
  }, actions: [] }) }] } } }
}

describe("an Own style's pictures", () => {
  it('are baked for an Own style only, named by its recipe, and an earlier recipe is removed', () => {
    const recipe = normalRecipe(christmas)
    const id = recipeId(recipe)
    const pictures = ownStylePictures(recipe)
    expect(pictures).toContain(`assets/images/ui-styles/own-${id}-frame.png`)
    expect(pictures).toContain(`assets/images/ui-styles/own-${id}-title.png`)
    const old = 'assets/images/ui-styles/own-0badc0de-frame.png'
    const builtIn = 'assets/images/ui-styles/cozy-frame.png'
    expect(ownStylePlan(snapshot('Own', christmas), [old, builtIn])).toEqual({ recipe, missing: pictures, stale: [old] })
    expect(ownStylePlan(snapshot('Own', christmas), [...pictures])).toEqual({ recipe, missing: [], stale: [] })
    expect(ownStylePlan(snapshot('Cozy', christmas), [old, ...pictures])).toEqual({ missing: [], stale: [old, ...pictures] })
    expect(ownStylePlan({}, [builtIn])).toEqual({ missing: [], stale: [] })
  })

  it('are all made again, the emblem too, for a drawn style whose pictures are not in the project', () => {
    const recipe = normalRecipe({ ...christmas, drawing: '0badc0de' })
    const pictures = ownStylePictures(recipe)
    expect(pictures).toContain('assets/images/ui-styles/drawn-0badc0de-emblem.png')
    expect(ownStylePlan(snapshot('Own', { ...christmas, drawing: '0badc0de' }), [])).toEqual({ recipe, missing: pictures, stale: [] })
  })

  it('include the pieces of play only where the drawing has them', () => {
    const names = (recipe: object) => ownStylePlan(snapshot('Own', { ...christmas, drawing: '0badc0de', window: 'Frame', ...recipe }), []).missing.map((file) => JSON.stringify(file)).join()
    expect(names({ hud: true })).toMatch(/timer[\s\S]*medal|timer[\s\S]*gold/)
    const shaped = names({ hud: true, shapes: true })
    for (const piece of ['clock', 'gauge', 'ribbon', 'score', 'gold']) expect(shaped).toContain(`-${piece}.png`)
    expect(shaped).not.toContain('timer')
    expect(names({})).not.toContain('timer')
  })

  it('include the pieces of its window shape', () => {
    const { missing } = ownStylePlan(snapshot('Own', { ...christmas, drawing: '0badc0de', window: 'Sign' }), [])
    for (const piece of ['chain', 'left', 'right']) expect(missing).toContain(`assets/images/ui-styles/drawn-0badc0de-${piece}.png`)
  })

  it('uses the recipe defaults when Own Style was never edited', () => {
    expect(ownStylePlan(snapshot('Own'), []).recipe).toEqual(normalRecipe(undefined))
  })

  it("draw each shape in the recipe's colours", () => {
    const palette = recipePalette(normalRecipe(christmas))
    expect(palette.panelTop).toBe('#FFF8F0')
    expect(palette.button).toBe('#C62828')
    expect(palette.rim).toBe('#2E7D32')
    expect(palette.closeMark).toBe('#FFFFFF')
    for (const value of Object.values(palette)) expect(value).toMatch(/^#[0-9A-F]{6}$/)
    expect(Object.keys(palette).sort()).toEqual(Object.keys(builtInPalette('Fantasy')).sort())
  })
})
