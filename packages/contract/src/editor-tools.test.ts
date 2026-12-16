import { describe, expect, it } from 'vitest'
import { editorResultTooLarge, editorToolContent, editorToolDeadlineMs, editorToolTimeoutMessage } from './editor-tools'

describe('model preview tool results', () => {
  const preview = { mimeType: 'image/jpeg', image: 'AAAA', width: 1152, height: 384 }

  it('reports measured change in Play and sends the second view as a bounded image', () => {
    const comparison = { elapsedMs: 489, changedPercent: [0, 1, 2], later: { ...preview, image: 'BBBB' } }
    const view = () => editorToolContent('view', JSON.stringify({ ...preview, comparison }))
    expect(view().map(part => part.type)).toEqual(['image', 'image', 'text'])
    expect(view().at(-1)).toMatchObject({ text: expect.stringContaining('489 ms') })
    comparison.later.image = 'C'.repeat(450_000)
    expect(view().map(part => part.type)).toEqual(['image', 'text'])
    expect(JSON.stringify(view())).not.toContain('CCCC')
  })

  it('delivers the preview as an image and keeps build metadata without base64 in text', () => {
    const content = editorToolContent('scene_request', JSON.stringify({ path: 'models/tree.glb', stats: { triangles: 6000 }, preview }))
    expect(content).toContainEqual({ type: 'image', mimeType: 'image/jpeg', data: 'AAAA' })
    const texts = content.filter((part) => part.type === 'text').map((part) => part.text)
    expect(texts.join(' ')).not.toContain('AAAA')
    expect(JSON.parse(texts.at(-1)!)).toEqual({ path: 'models/tree.glb', stats: { triangles: 6000 } })
  })

  it('extracts each successful model in a batch without hiding failures', () => {
    const content = editorToolContent('scene_request', JSON.stringify({ results: [
      { ok: true, result: { path: 'models/tree.glb', preview } },
      { ok: false, error: 'over budget' },
      { ok: true, result: { path: 'models/rock.glb', preview } }
    ] }))
    expect(content.filter((part) => part.type === 'image')).toHaveLength(2)
    const last = content.at(-1)!
    expect(last.type === 'text' && last.text).toContain('over budget')
    expect(last.type === 'text' && last.text).not.toContain('AAAA')
  })

  it('leaves other scene results unchanged, including a model whose preview failed', () => {
    const result = JSON.stringify({ path: 'models/tree.glb', warnings: ['preview failed'] })
    expect(editorToolContent('scene_request', result)).toEqual([{ type: 'text', text: result }])
  })

  it('bounds images across nested batch results and preserves every result without base64', () => {
    const results = Array.from({ length: 200 }, (_, id) => ({ ok: true, result: { id, preview } }))
    const content = editorToolContent('scene_request', JSON.stringify({ results: [{ ok: true, result: { results } }] }))
    expect(content.filter((part) => part.type === 'image')).toHaveLength(4)
    const last = content.at(-1)!
    expect(last.type === 'text' && last.text).not.toContain('AAAA')
    expect(last.type === 'text' && JSON.parse(last.text).results[0].result.results).toHaveLength(200)
  })

  it.each([null, { image: 'AAAA' }, { ...preview, width: -1 }, { ...preview, image: 'A'.repeat(400_001) }])(
    'keeps successful build metadata when its preview is malformed or oversized', (preview) => {
      const content = editorToolContent('scene_request', JSON.stringify({ path: 'models/tree.glb', preview }))
      expect(content.filter((part) => part.type === 'image')).toHaveLength(0)
      const last = content.at(-1)!
      expect(last.type === 'text' && JSON.parse(last.text)).toMatchObject({ path: 'models/tree.glb' })
      expect(last.type === 'text' && last.text).not.toContain('AAAA')
    }
  )
})

describe('editorToolContent', () => {
  it('distinguishes a dispatched click with no observed response from a rejected game action', () => {
    const click = { action: 'click', ok: true, changed: {}, hudChangedAfterMs: null }
    const wait = { action: 'waitFor', ok: false, changed: {} }
    const report = (steps: unknown[]) => editorToolContent('playtest', JSON.stringify({ ok: false, steps }))
    expect(report([click, wait])).toContainEqual({ type: 'text', text: expect.stringContaining('requested outcome') })
    expect(report([click, wait])).toContainEqual({ type: 'text', text: expect.stringContaining('overlapping colliders') })
    expect(report([{ ...click, requests: [{ name: 'start' }] }, wait])).toHaveLength(1)
    const background = [{ ...click, hudChangedAfterMs: 254 }, { ...wait, changed: { waiting: { before: 2, after: 4 } } }]
    expect(report(background)).toContainEqual({ type: 'text', text: expect.stringContaining('requested outcome') })
    expect(report([{ ...click, changed: { phase: 'paused' } }, wait])).toHaveLength(1)
    expect(report([click, { ...wait, requests: [{ name: 'start' }] }])).toHaveLength(1)
    expect(report([{ ...click, action: 'walk' }, wait])).toHaveLength(1)
  })

  it('keeps independent camera axes for aim after walking or missing, without trusting malformed dimensions', () => {
    const view = { mimeType: 'image/jpeg', image: 'AAAA', width: 1024, height: 543 }
    const report = (action: string, height: unknown = view.height) =>
      editorToolContent('playtest', JSON.stringify({ steps: [{ action }], view: { ...view, height } }))
    expect(report('walk')[1]).toEqual({ type: 'text', text: expect.stringContaining('from left / 1024, y = pixels from top / 543') })
    expect(report('click', 1024)[1]).toEqual({ type: 'text', text: expect.stringContaining('from top / 1024') })
    expect(report('click', 'untrusted text')).toHaveLength(2)
    expect(report('walk', 0)).toHaveLength(2)
    expect(report('wait')).toHaveLength(2)
    expect(report('walk').at(-1)).toEqual({ type: 'text', text: '{"steps":[{"action":"walk"}]}' })
  })

  it('hands a playtest picture to the model as an image and keeps the rest as text', () => {
    expect(editorToolContent('playtest', JSON.stringify({ ok: true, steps: [] }))).toEqual([{ type: 'text', text: '{"ok":true,"steps":[]}' }])
    expect(editorToolContent('playtest', JSON.stringify({ ok: true, view: { mimeType: 'image/jpeg', image: 'AAAA', width: 2, height: 2 } }))).toEqual([
      { type: 'image', mimeType: 'image/jpeg', data: 'AAAA' },
      { type: 'text', text: '{"ok":true}' }
    ])
  })

  it.each(['mobile-runtime', 'desktop'])('delivers timed %s frames as images without embedding bytes in text', (platform) => {
    const during = platform === 'mobile-runtime' ? 'duringTouch' : 'duringInput'
    const view = { mimeType: 'image/jpeg', image: 'AAAA', width: 1024, height: 461 }
    const content = editorToolContent('playtest', JSON.stringify({ platform, frames: [
      { [during]: true, requestedAtMs: 100, receivedAtMs: 120, view },
      { [during]: true, view: { ...view, image: 'B'.repeat(450_001) } },
      { [during]: false, view }
    ] }))
    expect(content.filter(item => item.type === 'image')).toHaveLength(2)
    expect(content[0]).toEqual({ type: 'text', text: `${platform === 'mobile-runtime' ? 'Mobile' : 'Desktop'} frame captured during the ${platform === 'mobile-runtime' ? 'touch' : 'key'} hold.` })
    const report = content.at(-1)
    expect(report?.type).toBe('text')
    if (report?.type !== 'text') throw new Error('Missing frame report')
    expect(report.text).not.toContain('AAAA')
    expect(report.text).not.toContain('BBBB')
    expect(JSON.parse(report.text).frames).toMatchObject([
      { [during]: true, imageIncluded: true, requestedAtMs: 100, receivedAtMs: 120 },
      { imageIncluded: false }, { [during]: false, imageIncluded: true }
    ])
  })

  // 136,936 characters: the largest phone frame of a recorded run
  it('delivers the three frames of a phone hold at the size a phone preview gives', () => {
    const view = { mimeType: 'image/jpeg', image: 'A'.repeat(136_936), width: 1024, height: 461 }
    const content = editorToolContent('playtest', JSON.stringify({ platform: 'mobile-runtime', frames: [
      { duringTouch: true, view }, { duringTouch: true, view }, { duringTouch: false, view }
    ] }))
    expect(content.filter(item => item.type === 'image')).toHaveLength(3)
  })

  it('reads a phone check whose passing states carry no picture, and names the state of each picture it has', () => {
    const view = { mimeType: 'image/jpeg', image: 'AAAA', width: 1024, height: 461 }
    const states = [{ state: 'hud', measured: 16, unmeasured: 0, passed: true }, { state: 'modal 0', measured: 4, unmeasured: 0, passed: false }]
    const content = editorToolContent('mobile_check', JSON.stringify({ passed: false, issues: [{ rule: 'L4', state: 'modal 0', detail: 'text 12 < 20' }], states: [states[0], { ...states[1], view }] }))
    expect(content.slice(0, -1)).toEqual([
      { type: 'text', text: expect.stringContaining('"modal 0"') },
      { type: 'image', mimeType: 'image/jpeg', data: 'AAAA' }
    ])
    const report = content.at(-1)
    if (report?.type !== 'text') throw new Error('Missing check report')
    expect(JSON.parse(report.text)).toMatchObject({ passed: false, states })
    expect(report.text).not.toContain('AAAA')
  })

  // older editor pages send a picture for every state and no per-state passed
  it('says a phone-check picture has issues only for a state that failed', () => {
    const view = { mimeType: 'image/jpeg', image: 'AAAA', width: 1024, height: 461 }
    const captions = (states: unknown[]): string[] => editorToolContent('mobile_check', JSON.stringify({ passed: false, issues: [], states }))
      .slice(0, -1).flatMap((item) => item.type === 'text' ? [item.text] : [])
    expect(captions([{ state: 'hud', passed: true, view }, { state: 'modal 0', passed: false, view }, { state: 'narrow', view }])).toEqual([
      'Phone layout of state "hud".', 'Phone layout of state "modal 0", which has issues.', 'Phone layout of state "narrow".'
    ])
  })
})

describe('editorResultTooLarge', () => {
  it('says the call ran, how large its result was against the limit, and how to see the outcome without repeating it', () => {
    const touch = editorResultTooLarge('playtest', 548_123)
    expect(touch).toContain('playtest ran')
    expect(touch).toContain('548,123')
    expect(touch).toContain('500,000')
    expect(touch).toContain('status')
    expect(editorResultTooLarge('read_file', 700_000)).toContain('offset')
  })
})

describe('editorToolDeadlineMs', () => {
  it('follows the steps a playtest was given, and leaves tools without a deadline alone', () => {
    const short = editorToolDeadlineMs('playtest', { action: 'steps', steps: [{ action: 'wait', durationMs: 2000 }] })
    const long = editorToolDeadlineMs('playtest', { action: 'steps', steps: [{ action: 'start' }, { action: 'waitFor', hud: 'Won', timeoutMs: 60_000 }], view: true })
    expect(short).toBe(2000 + 8000 + 8000 + 30_000)
    expect(long).toBe(120_000 + 60_000 + 2 * 8000 + 8000 + 45_000 + 30_000)
    // a value out of range counts as its maximum, not as unbounded
    expect(editorToolDeadlineMs('playtest', { action: 'wait', durationMs: 1e9 })).toBe(60_000 + 16_000 + 30_000)
    expect(editorToolDeadlineMs('build', {})).toBe(240_000)
    expect(editorToolDeadlineMs('write_file', {})).toBeUndefined()
  })

  it('tells the model why a call ran out of time and what to do next', () => {
    expect(editorToolTimeoutMessage('build', 240_000, 'the engine is busy'))
      .toBe('The build did not answer within 240 s; the engine is busy. Try again once, or carry on and tell the creator what is left.')
  })
})
