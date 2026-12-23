import { describe, expect, it, vi } from 'vitest'
import { object } from '../../../contract/src/assistant.ts'
import type { ImageProvider } from './images.ts'
import type { BrowserCall } from './types.ts'
import { drawUiStyle } from './ui-style.ts'

const args = { theme: 'a football stadium at night', window: 'Shield', props: 'left: a whistle; right: a boot', emblem: 'a football over a laurel', panel: 'pitch green #0F4A2A', banner: 'navy', button: 'trophy gold',
  text: '#FFFFFF', titleFont: 'Bebas Neue', bodyFont: 'Roboto Condensed' }
const ownStyle = { shape: 'Decentraland', drawing: '0badc0de' }

function setup(cuts: unknown[], refusals: Array<string | null> = []) {
  const requests: string[] = []
  const windows: unknown[] = []
  const call: BrowserCall = async (_tool, input) => {
    const type = object(input.request) ? String(input.request.type) : ''
    requests.push(type)
    windows.push(object(input.request) ? input.request.window : undefined)
    return JSON.stringify(type === 'uiSheetTemplate' ? { template: 'TEMPLATE' } : cuts.shift())
  }
  const generate = vi.fn<ImageProvider['generate']>(async () => ({ mimeType: 'image/png', data: 'SHEET' }))
  return { call, requests, windows, generate, images: { generate, refusal: async () => refusals.shift() ?? null } }
}

describe('draw_ui_style', () => {
  it('draws over the template and answers with the settings and a small picture, not the sheet', async () => {
    const { call, generate, images } = setup([{ ownStyle, preview: 'SMALL' }])
    const result = await drawUiStyle(args, call, images)
    expect(generate).toHaveBeenCalledTimes(1)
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
    expect(windows).toEqual(['Shield', 'Shield'])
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

  it('refuses a brief with a part missing', async () => {
    const { call, images } = setup([])
    await expect(drawUiStyle({ ...args, text: 'white' }, call, images)).rejects.toThrow('#RRGGBB')
  })
})
