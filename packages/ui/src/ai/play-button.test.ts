import { expect, it } from 'vitest'
import { aimAtButton } from './play-button'

const canvas = { UiCanvasInformation: { width: 600, height: 400 } }
const rect = { x: 100, y: 150, width: 100, height: 100 }
const control = {
  UiTransform: { elementId: 'retry' }, PointerEvents: {},
  UiLayoutFeedback: { rect, visible: true, drawOrder: 1 }
}
const label = { UiTransform: { elementId: 'label', parent: 2 }, UiText: { value: 'Try again' }, UiLayoutFeedback: { rect, visible: true } }
const snapshot = { 0: canvas, 1: control, 2: { UiTransform: { parent: 1 } }, 3: label }

it('uses the live canvas and follows unmeasured parents', () => {
  for (const name of ['retry', 'Try again']) {
    expect(aimAtButton(snapshot, name)).toMatchObject({ x: 0.25, y: 0.5, elementId: 'retry' })
  }
})

it('rejects duplicates, detached labels, cycles, hidden, clipped and covered buttons', () => {
  expect(() => aimAtButton({ ...snapshot, 4: control }, 'retry')).toThrow('Found 2')
  expect(() => aimAtButton({ ...snapshot, 2: { UiTransform: { parent: 3 } } }, 'Try again')).toThrow('Found 0')
  expect(() => aimAtButton({ ...snapshot, 1: { ...control, UiLayoutFeedback: { rect, visible: false } } }, 'Try again')).toThrow('Found 0')
  expect(() => aimAtButton({ ...snapshot, 1: { ...control, UiLayoutFeedback: { rect, visibleRect: {}, visible: true } } }, 'retry')).toThrow('clipped')
  const overlay = { UiTransform: { pointerFilter: 1 }, UiLayoutFeedback: { rect, visible: true, drawOrder: 2 } }
  expect(() => aimAtButton({ ...snapshot, 4: overlay }, 'retry')).toThrow('covered')
})
