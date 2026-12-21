import { afterEach, expect, it, vi } from 'vitest'
import { BACKGROUND_SKIPPED, BACKGROUND_TIMEOUT, MOBILE_VIEW_INTERRUPTED, MOBILE_VIEW_SKIPPED,
  editorToolDeadlineMs, type BrowserToolCall } from '@dcl-editor/contract'
import { recordChildren } from '@ui/ai/child-batches'
import { turnTools } from './deadline'

const call = (tool: BrowserToolCall['tool'], args: Record<string, unknown> = {}): BrowserToolCall =>
  ({ kind: 'call', turnId: 'turn', callId: 'id', tool, args })
const signal = new AbortController().signal
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

it.each([call('build'), call('playtest', { action: 'status' }), call('playtest', { action: 'stop' })])(
  'prevents hidden retries only after an actual $tool timeout and resumes when visible', async request => {
    vi.useFakeTimers()
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const tab = { visibilityState: 'hidden' }
    vi.stubGlobal('document', tab)
    const run = turnTools()
    const execute = vi.fn(async () => 'ok')
    expect(await run(execute, request, signal)).toBe('ok')
    execute.mockImplementationOnce(() => new Promise<string>(() => {}))
    const stalled = expect(run(execute, request, signal)).rejects.toThrow(BACKGROUND_TIMEOUT)
    await vi.advanceTimersByTimeAsync((editorToolDeadlineMs(request.tool, request.args) ?? 0) + 1000)
    await stalled
    for (let i = 0; i < 2; i++) await expect(run(execute, request, signal)).rejects.toThrow(BACKGROUND_SKIPPED)
    expect(execute).toHaveBeenCalledTimes(2)
    expect(await run(execute, call('read_file'), signal)).toBe('ok')
    if (request.args.action !== 'stop') expect(await run(execute, call('playtest', { action: 'stop' }), signal)).toBe('ok')
    expect(await turnTools()(execute, request, signal)).toBe('ok')
    tab.visibilityState = 'visible'
    expect(await run(execute, request, signal)).toBe('ok')
    expect(vi.getTimerCount()).toBe(0)
  })

it('leaves a dismissed phone alone until restored and never blocks other pictures', async () => {
  const run = turnTools()
  const phone = call('view', { target: 'mobile', openIfClosed: true })
  let mode = 'closed'
  vi.stubGlobal('window', { editorShell: { phonePreviewState: () => ({ mode }) } })
  const execute = vi.fn(async () => 'picture').mockRejectedValueOnce(new Error(MOBILE_VIEW_INTERRUPTED))
  await expect(run(execute, phone, signal)).rejects.toThrow(MOBILE_VIEW_INTERRUPTED)
  await expect(run(execute, phone, signal)).rejects.toThrow(MOBILE_VIEW_SKIPPED)
  expect(await run(execute, call('view', { target: 'editor' }), signal)).toBe('picture')
  mode = 'minimized'
  await expect(run(execute, phone, signal)).rejects.toThrow(MOBILE_VIEW_SKIPPED)
  mode = 'embedded'
  expect(await run(execute, phone, signal)).toBe('picture')
  expect(execute).toHaveBeenCalledTimes(3)
})

it.each(['closed', 'minimized', 'embedded'])('preserves the creator choice of %s after parallel phone startup', async mode => {
  let current = 'closed'
  const phonePreview = vi.fn(async () => { current = 'embedded'; return { ok: true } })
  vi.stubGlobal('window', { editorShell: { phonePreview, phonePreviewState: () => ({ mode: current }), capturePhonePreview: vi.fn() } })
  const run = turnTools()
  const execute = vi.fn(async () => 'ok')
  await run(execute, call('playtest', { action: 'start', preparePhone: true }), signal)
  expect(phonePreview).toHaveBeenCalledOnce()
  current = mode
  const next = run(execute, call('view', { target: 'mobile', openIfClosed: true }), signal)
  if (mode === 'embedded') await expect(next).resolves.toBe('ok')
  else await expect(next).rejects.toThrow(MOBILE_VIEW_SKIPPED)
  expect(phonePreview).toHaveBeenCalledOnce()
  expect(execute).toHaveBeenCalledTimes(mode === 'embedded' ? 2 : 1)
})

it('does not open a phone speculatively, in a hidden tab, or over an existing preview', async () => {
  let mode = 'closed'
  const phonePreview = vi.fn()
  const tab = { visibilityState: 'visible' }
  vi.stubGlobal('document', tab)
  vi.stubGlobal('window', { editorShell: { phonePreview, phonePreviewState: () => ({ mode }), capturePhonePreview: vi.fn() } })
  const run = turnTools()
  const execute = vi.fn(async () => 'ok')
  const lead = call('view', { target: 'editor', preparePhone: true })
  await run(execute, call('playtest', { action: 'start' }), signal)
  tab.visibilityState = 'hidden'
  await run(execute, lead, signal)
  tab.visibilityState = 'visible'
  for (mode of ['embedded', 'tab', 'minimized']) await run(execute, lead, signal)
  expect(phonePreview).not.toHaveBeenCalled()
})

it('measures visible but stalled scene edits without activating the validation worker', async () => {
  vi.useFakeTimers({ toFake: ['performance', 'setTimeout', 'clearTimeout'] })
  let tick = () => {}
  const view = Object.assign(new EventTarget(), {
    requestAnimationFrame: vi.fn((fn: () => void) => { tick = fn; return 42 }),
    cancelAnimationFrame: vi.fn()
  })
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible', hasFocus: () => false, defaultView: view })
  vi.stubGlobal('document', doc)
  const report = vi.fn()
  const run = turnTools()
  await run(async (_, inner) => {
    recordChildren(inner, [{ type: 'createEntity', parent: 'private' }])
    await vi.advanceTimersByTimeAsync(800)
    tick()
    await vi.advanceTimersByTimeAsync(200)
    return 'ok'
  }, call('scene_request'), signal, report)
  expect(report).toHaveBeenCalledWith({
    children: { requested: 1, groups: 0, grouped: 0, applied: 0, retry: 0 },
    visibility: 'visible', clock: 'none', render: { focus: 'unfocused', elapsedMs: 1000, frames: 1, maxGapMs: 800 }
  })
  expect(view.cancelAnimationFrame).toHaveBeenCalledWith(42)
  await expect(run(async () => {
    view.dispatchEvent(new Event('focus'))
    doc.dispatchEvent(new Event('visibilitychange'))
    await vi.advanceTimersByTimeAsync(900)
    throw new Error('interrupted')
  }, call('build'), signal, report)).rejects.toThrow('interrupted')
  expect(report).toHaveBeenLastCalledWith({
    visibility: 'mixed', clock: 'control', render: { focus: 'mixed', elapsedMs: 900, frames: 0, maxGapMs: 900 }
  })
  expect(view.cancelAnimationFrame).toHaveBeenCalledTimes(2)
  await run(async () => 'ok', call('scene_request'), signal)
  await run(async () => 'ok', call('read_file'), signal, report)
  expect(view.requestAnimationFrame).toHaveBeenCalledTimes(3)
  expect(report).toHaveBeenCalledTimes(2)
})
