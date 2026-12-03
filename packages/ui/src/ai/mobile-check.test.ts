import { afterEach, expect, it, vi } from 'vitest'
import { mobileCheck } from './mobile-check'

const mock = vi.hoisted(() => ({ modal: -1, content: 'missing' }))
vi.mock('@scene/state', () => ({ state: { frozen: false } }))
vi.mock('@scene/inspector', () => ({ writeCustomComponent: async (_entity: string, _name: string, value: { modal: number }) => { mock.modal = value.modal } }))
vi.mock('../engine/cmd', () => ({ cmd: { crdtSnapshot: async () => snapshot() } }))
vi.mock('./playtest', () => ({ playtestPlatform: () => 'mobile', playtest: vi.fn() }))
vi.mock('./view', () => ({ captureView: async () => ({ image: 'scene-view' }) }))

function node(elementId: string, parent = 0) {
  return { UiTransform: { elementId, parent }, UiLayoutFeedback: { visible: true, rect: { x: 600, y: 80, width: 200, height: 60 } } }
}

function snapshot(): Record<string, Record<string, unknown>> {
  const result: Record<string, Record<string, unknown>> = {
    '0': { UiCanvasInformation: { width: 1600, height: 720 } },
    '10': node('hud:modals:1'),
    '11': { ...node('score'), UiText: { value: 'Score 0', fontSize: 24 } }
  }
  if (mock.modal === 0 && mock.content !== 'missing') result['20'] = node(`hud:modal:${mock.content === 'other' ? 1 : 0}`)
  if (mock.modal === 0 && ['visible', 'other'].includes(mock.content)) {
    result['21'] = { UiTransform: { parent: 20 } }
    result['22'] = { ...node('results-panel', 21), UiText: { value: 'Round complete', fontSize: 24 } }
  }
  return result
}

afterEach(() => vi.useRealTimers())

it.each(['missing', 'empty', 'other', 'visible'])('requires measured content inside the requested modal (%s)', async (content) => {
  vi.useFakeTimers()
  mock.modal = -1
  mock.content = content
  const pending = mobileCheck(new AbortController().signal, async () => new Map())
  await vi.runAllTimersAsync()
  const result = await pending as { issues: Array<{ rule: string; state: string }>; passed: boolean }
  const missingModal = result.issues.filter(issue => issue.rule === 'M1')
  expect(missingModal).toEqual(content === 'visible' ? [] : [expect.objectContaining({ state: 'modal 0' })])
  if (content !== 'visible') expect(result.passed).toBe(false)
  expect(mock.modal).toBe(-1)
})
