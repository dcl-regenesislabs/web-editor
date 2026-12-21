import { describe, expect, it } from 'vitest'
import { buttonPoint } from './button-point'

const canvas = { UiCanvasInformation: { width: 1000, height: 500 } }
const rect = { x: 400, y: 50, width: 200, height: 60 }
const feedback = { rect, visible: true, drawOrder: 2 }
const button = { UiTransform: {}, UiLayoutFeedback: feedback, PointerEvents: {} }
const label = { UiTransform: { parent: 2 }, UiText: { value: ' Iniciar ' }, UiLayoutFeedback: feedback }
const scene = { 0: canvas, 1: button, 2: { UiTransform: { parent: 1 } }, 3: label }

describe('click by visible button text', () => {
  it('finds a translated label through an unmeasured wrapper and uses the measured canvas', () => {
    expect(buttonPoint(scene, 'iniciar')).toEqual({ x: 0.5, y: 0.16 })
    expect(buttonPoint({ ...scene, 0: { UiCanvasInformation: { width: 2000, height: 1000 } } }, 'INICIAR'))
      .toEqual({ x: 0.25, y: 0.08 })
  })
  it('accepts a labelled target itself and ignores hidden duplicates', () => {
    const target = { ...button, UiText: { value: 'Go' } }
    expect(buttonPoint({ 0: canvas, 1: target, 2: { ...target, UiLayoutFeedback: { ...feedback, visible: false } } }, 'Go'))
      .toEqual({ x: 0.5, y: 0.16 })
  })
  it('refuses duplicates, partial matches and unrelated HUD text', () => {
    expect(() => buttonPoint({ ...scene, 4: { ...button, UiText: label.UiText } }, 'iniciar')).toThrow('Several')
    expect(() => buttonPoint(scene, 'inicia')).toThrow('No measured')
    expect(() => buttonPoint({ ...scene, 2: { UiTransform: { parent: 3 } } }, 'iniciar')).toThrow('No measured')
  })
  it('rejects missing or clipped geometry and overlays that intercept presses', () => {
    expect(() => buttonPoint({ ...scene, 0: {} }, 'iniciar')).toThrow('canvas')
    const clipped = { ...button, UiLayoutFeedback: { ...feedback, visibleRect: { ...rect, width: 50 } } }
    expect(() => buttonPoint({ ...scene, 1: clipped }, 'iniciar')).toThrow('fully visible')
    const blocker = { UiTransform: { pointerFilter: 1 }, UiLayoutFeedback: { ...feedback, drawOrder: 3 } }
    expect(() => buttonPoint({ ...scene, 4: blocker }, 'iniciar')).toThrow('covers')
  })
})
