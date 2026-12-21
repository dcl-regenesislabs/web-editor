import { afterEach, expect, it, vi } from 'vitest'
import { mobileCheck } from './mobile-check'

const mock = vi.hoisted(() => ({
  platform: 'mobile', start: vi.fn(async () => {}), playtest: vi.fn(async () => {}),
  snapshots: vi.fn<() => Record<string, Record<string, unknown>>>(),
  modal: -1, content: 'missing', image: 'editor-view',
  // as view.ts answers: with no target, an embedded phone preview is what gets pictured
  capture: vi.fn(async (request: { target?: string }) => ({ mimeType: 'image/jpeg', image: request.target === 'editor' ? mock.image : 'phone-view', width: 1024, height: 461, framed: null }))
}))
vi.mock('@scene/state', () => ({ state: { frozen: false } }))
vi.mock('@scene/inspector', () => ({ writeCustomComponent: async (_entity: string, _name: string, value: { modal: number }) => { mock.modal = value.modal } }))
vi.mock('../engine/cmd', () => ({ cmd: { crdtSnapshot: async () => mock.snapshots() ?? snapshot() } }))
vi.mock('./playtest', () => ({ playtestPlatform: () => mock.platform, playtest: mock.playtest, startLayoutPlay: mock.start }))
vi.mock('./view', () => ({ captureView: mock.capture }))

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

afterEach(() => {
  vi.useRealTimers()
  mock.image = 'editor-view'
  mock.platform = 'mobile'
  mock.snapshots.mockReset()
  vi.clearAllMocks()
})

const HUD_BUTTONS = ['IA_PRIMARY', 'IA_SECONDARY', 'IA_ACTION_3', 'IA_ACTION_4', 'IA_ACTION_5', 'IA_ACTION_6']
// a scene whose code reads every button the phone shows passes the touch rules; one that reads none fails C2 on the HUD
const reading = (buttons: string[]) => async () => new Map([['src/game.ts', new TextEncoder().encode(buttons.map(name => `InputAction.${name}`).join(' '))]])

interface Checked { passed: boolean; pictures: string; states: Array<{ state: string; passed: boolean; view?: { image: string } }> }
async function check(content: string, buttons: string[]): Promise<Checked> {
  vi.useFakeTimers()
  mock.modal = -1
  mock.content = content
  const pending = mobileCheck(new AbortController().signal, reading(buttons))
  await vi.runAllTimersAsync()
  return await pending as Checked
}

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

it('pictures only the state that has an issue, from the editor view the rules measured', async () => {
  const result = await check('missing', HUD_BUTTONS)
  expect(result.states).toMatchObject([{ state: 'hud', passed: true }, { state: 'modal 0', passed: false, view: { image: 'editor-view' } }])
  expect(result.states[0]).not.toHaveProperty('view')
  expect(result.pictures).toContain('Passed, no picture: hud.')
})

it('pictures the HUD when only a touch-button rule fails there', async () => {
  const result = await check('visible', [])
  expect(result.states).toMatchObject([{ state: 'hud', passed: false, view: { image: 'editor-view' } }, { state: 'modal 0', passed: true }])
  expect(result.states[1]).not.toHaveProperty('view')
})

it('takes no picture of a check that passes', async () => {
  const result = await check('visible', HUD_BUTTONS)
  expect(result).toMatchObject({ passed: true, states: [{ state: 'hud', passed: true }, { state: 'modal 0', passed: true }] })
  expect(mock.capture).not.toHaveBeenCalled()
})

it('stops adding pictures once the result is full, and names the failing state left without one', async () => {
  mock.image = 'x'.repeat(300_000)
  const result = await check('missing', [])
  expect(result.states.map(state => state.view?.image.length)).toEqual([300_000, undefined])
  expect(result.pictures).toContain('modal 0')
  expect(JSON.stringify(result).length).toBeLessThanOrEqual(500_000)
})

it('accounts separately for startup, waiting for the HUD and inspecting dialogs', async () => {
  const result = await check('visible', HUD_BUTTONS)
  expect(result).toMatchObject({ timingMs: { start: 0, ready: 0, hud: 500, modals: 500 } })
})

it('waits for layout feedback and includes a dialog that registers after the first frame', async () => {
  vi.useFakeTimers()
  mock.platform = 'desktop'
  mock.content = 'visible'
  mock.modal = -1
  const canvas = { UiCanvasInformation: { width: 1600, height: 720 } }
  mock.snapshots.mockReturnValueOnce({ '0': canvas, '10': { UiTransform: { elementId: 'hud:modals:0' } } })
    .mockReturnValueOnce({ '0': canvas, '10': node('hud:modals:0') })
  const run = mobileCheck(new AbortController().signal, reading(HUD_BUTTONS), true)
  await vi.runAllTimersAsync()
  expect(await run).toMatchObject({
    timingMs: { ready: 200, layoutOnly: true }, passed: true,
    states: [{ state: 'hud', measured: 2 }, { state: 'modal 0', measured: 4 }]
  })
  expect(mock.start).toHaveBeenCalledOnce()
  expect(mock.playtest).not.toHaveBeenCalled()
  expect(mock.modal).toBe(-1)
})

it('keeps the full playtest by default and reuses an active phone', async () => {
  vi.useFakeTimers()
  mock.platform = 'desktop'
  const signal = new AbortController().signal
  const first = mobileCheck(signal, reading([]))
  await vi.runAllTimersAsync()
  await first
  mock.platform = 'mobile'
  const next = mobileCheck(signal, reading([]), true)
  await vi.runAllTimersAsync()
  await next
  expect(mock.playtest).toHaveBeenCalledTimes(1)
  expect(mock.start).not.toHaveBeenCalled()
})

it('restores the preview if cancelled while the HUD is settling', async () => {
  vi.useFakeTimers()
  mock.platform = 'desktop'
  const controller = new AbortController()
  const pending = mobileCheck(controller.signal, reading([]), true)
  await vi.advanceTimersByTimeAsync(100)
  expect(mock.modal).toBe(-2)
  controller.abort()
  const rejected = expect(pending).rejects.toThrow()
  await vi.runAllTimersAsync()
  await rejected
  expect(mock.modal).toBe(-1)
})
