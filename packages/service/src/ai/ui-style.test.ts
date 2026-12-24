import { describe, expect, it, vi } from 'vitest'
import { object } from '../../../contract/src/assistant.ts'
import type { ImageProvider } from './images.ts'
import type { BrowserCall } from './types.ts'
import { drawUiStyle } from './ui-style.ts'

const args = { theme: 'a football stadium at night', window: 'Shield', props: 'left: a whistle; right: a boot', emblem: 'a football over a laurel', hud: 'time: a stopwatch; coin: a gold ball; health: a heart', panel: 'pitch green #0F4A2A', banner: 'navy', button: 'trophy gold',
  text: '#FFFFFF', titleFont: 'Bebas Neue', bodyFont: 'Roboto Condensed' }
const ownStyle = { shape: 'Decentraland', drawing: '0badc0de' }

function setup(cuts: unknown[], refusals: Array<string | null> = [], huds: unknown[] = [{ ownStyle: { ...ownStyle, hud: true }, preview: 'HUD' }]) {
  const requests: string[] = []
  const windows: unknown[] = []
  const call: BrowserCall = async (_tool, input) => {
    const type = object(input.request) ? String(input.request.type) : ''
    requests.push(type)
    windows.push(object(input.request) ? input.request.window : undefined)
    return JSON.stringify(type === 'uiSheetTemplate' ? { template: 'TEMPLATE' } : type === 'uiHudTemplate' ? { template: 'HUD TEMPLATE' } : type === 'saveUiHud' ? huds.shift() : cuts.shift())
  }
  const generate = vi.fn<ImageProvider['generate']>(async () => ({ mimeType: 'image/png', data: 'SHEET' }))
  return { call, requests, windows, generate, images: { generate, refusal: async () => refusals.shift() ?? null } }
}

describe('draw_ui_style', () => {
  it('draws over the template and answers with the settings and a small picture, not the sheet', async () => {
    const { call, generate, images } = setup([{ ownStyle, preview: 'SMALL' }])
    const result = await drawUiStyle(args, call, images)
    expect(generate).toHaveBeenCalledTimes(2)
    expect(generate.mock.calls[0][0]).toMatchObject({ format: 'png', references: [{ data: 'TEMPLATE' }] })
    expect(generate.mock.calls[0][0].prompt).not.toContain('The last drawing')
    expect(result.content[0]).toEqual({ type: 'image', mimeType: 'image/jpeg', data: 'SMALL' })
    expect(JSON.stringify(result.content)).toContain('0badc0de')
    expect(JSON.stringify(result.content)).not.toContain('SHEET')
  })

  it('draws again with what the checks found, and stops at three', async () => {
    const failed = { problems: ['The button is too dark.'] }
    const again = setup([failed, { ownStyle }])
    await drawUiStyle({ ...args, revise: 'more gold' }, again.call, again.images)
    expect(again.generate.mock.calls[0][0].prompt).toContain('- more gold')
    expect(again.generate.mock.calls[1][0].prompt).toContain('- The button is too dark.')

    const never = setup([failed, failed, failed, failed])
    const result = await drawUiStyle(args, never.call, never.images)
    expect(never.generate).toHaveBeenCalledTimes(3)
    expect(result.content).toEqual([{ type: 'text', text: expect.stringContaining('nothing was saved: The button is too dark.') }])
  })

  it('respects the day count before the first drawing and between tries', async () => {
    const spent = setup([], ['No more today.'])
    expect((await drawUiStyle(args, spent.call, spent.images)).content).toEqual([{ type: 'text', text: expect.stringContaining('No more today.') }])
    expect(spent.requests).toEqual([])
    const last = setup([{ problems: ['x'] }], [null, 'No more today.'])
    const result = await drawUiStyle(args, last.call, last.images)
    expect(last.generate).toHaveBeenCalledTimes(1)
    expect(result.content).toEqual([{ type: 'text', text: expect.stringMatching(/No more today\. In your reply tell the creator.*Own style without a drawing/) }])
  })

  it('has the creator told when the image model itself is at its limit, and leaves a stopped turn stopped', async () => {
    const { call, generate, images } = setup([])
    generate.mockRejectedValue(new Error('The image model has reached its ChatGPT usage limit. Try again later.'))
    expect((await drawUiStyle(args, call, images)).content).toEqual([{ type: 'text',
      text: expect.stringMatching(/usage limit\. Try again later\. In your reply tell the creator.*Own style without a drawing/) }])
    await expect(drawUiStyle(args, call, images, AbortSignal.abort())).rejects.toThrow('usage limit')
  })

  it('asks for the window shape it was given, on the template, in the words and in the cut', async () => {
    const { call, windows, generate, images } = setup([{ ownStyle }])
    await drawUiStyle(args, call, images)
    expect(windows.slice(0, 2)).toEqual(['Shield', 'Shield'])
    expect(generate.mock.calls[0][0].prompt).toContain('the window as a shield')
    expect(generate.mock.calls[0][0].prompt).toContain('left: a whistle; right: a boot')
    const words: Record<string, string> = { Scroll: 'one roller', Sign: 'vertical chain', Frame: 'the window, a sturdy decorated border' }
    for (const [window, said] of Object.entries(words)) {
      const other = setup([{ ownStyle }])
      await drawUiStyle({ ...args, window }, other.call, other.images)
      expect(other.generate.mock.calls[0][0].prompt).toContain(said)
    }
    await expect(drawUiStyle({ ...args, window: 'Hexagon' }, call, images)).rejects.toThrow('window (Frame, Scroll, Sign or Shield)')
  })

  it('draws in the finish it was given, a painted one when none was, and lets the theme win', async () => {
    const { call, generate, images } = setup([{ ownStyle }, { ownStyle }], [], [{ ownStyle }, { ownStyle }])
    await drawUiStyle(args, call, images)
    await drawUiStyle({ ...args, finish: 'Paper' }, call, images)
    expect(generate.mock.calls[0][0].prompt).toContain('big-budget fantasy game')
    expect(generate.mock.calls[2][0].prompt).toMatch(/storybook: cut paper[\s\S]*follow the theme/)
    await expect(drawUiStyle({ ...args, finish: 'Loud' }, call, images)).rejects.toThrow('finish (Cartoon, Painted, Clean, Soft, Neon, Paper)')
  })

  it('draws the pieces of play after the first sheet, in its style', async () => {
    const { call, requests, generate, images } = setup([{ ownStyle, preview: 'SMALL' }])
    const result = await drawUiStyle(args, call, images)
    expect(requests).toEqual(['uiSheetTemplate', 'saveUiStyle', 'uiHudTemplate', 'saveUiHud'])
    expect(generate.mock.calls[1][0]).toMatchObject({ references: [{ data: 'HUD TEMPLATE' }, { data: 'SHEET' }] })
    expect(generate.mock.calls[1][0].prompt).toContain('time: a stopwatch')
    expect(result.content.filter((part) => part.type === 'image')).toHaveLength(2)
    expect(JSON.stringify(result.content)).toContain('hud')
  })

  it('keeps the style when the pieces of play fail their checks, the count or the model', async () => {
    const failed = { problems: ['The coin is missing.'] }
    const checks = setup([{ ownStyle }], [], [failed, failed, failed])
    const kept = JSON.stringify((await drawUiStyle(args, checks.call, checks.images)).content)
    expect(checks.generate).toHaveBeenCalledTimes(3)
    expect(checks.generate.mock.calls[2][0].prompt).toContain('- The coin is missing.')
    expect(kept).toContain('0badc0de')
    expect(kept).toContain('The coin is missing.')

    const spent = setup([{ ownStyle }], [null, 'No more today.'])
    expect(JSON.stringify((await drawUiStyle(args, spent.call, spent.images)).content)).toMatch(/0badc0de[\s\S]*No more today|No more today[\s\S]*0badc0de/)

    const down = setup([{ ownStyle }])
    down.generate.mockResolvedValueOnce({ mimeType: 'image/png', data: 'SHEET' }).mockRejectedValueOnce(new Error('The image model is busy.'))
    expect(JSON.stringify((await drawUiStyle(args, down.call, down.images)).content)).toContain('0badc0de')
  })

  it('refuses a brief with a part missing', async () => {
    const { call, images } = setup([])
    await expect(drawUiStyle({ ...args, text: 'white' }, call, images)).rejects.toThrow('#RRGGBB')
  })
})
