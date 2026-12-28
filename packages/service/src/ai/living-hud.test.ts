import { describe, expect, it, vi } from 'vitest'
import { object } from '../../../contract/src/assistant.ts'
import type { ImageProvider } from './images.ts'
import type { BrowserCall } from './types.ts'
import { drawLivingHud } from './living-hud.ts'

const args = { theme: 'a pirate cove at night', finish: 'Painted', vessel: 'a bottle of rum', strip: 'a fuse', eater: 'a grinning spark', token: 'a doubloon', curtain: 'tentacles',
  parcel: 'a chest that opens into a map', button: 'a crimson plank', text: '#3A2210' }

function setup(problems: Record<string, string[][]> = {}, refusals: Array<string | null> = []) {
  const requests: Array<Record<string, unknown>> = []
  const call: BrowserCall = async (_tool, input) => {
    const request = object(input.request) ? input.request : {}
    requests.push(request)
    if (request.type === 'checkLivingSheet') return JSON.stringify({ problems: problems[String(request.sheet)]?.shift() ?? [] })
    return JSON.stringify({ art: { drawing: request.drawing, level: '1 2' }, preview: 'SMALL' })
  }
  const generate = vi.fn<ImageProvider['generate']>(async () => ({ mimeType: 'image/png', data: 'SHEET' }))
  return { call, requests, generate, images: { generate, refusal: async () => refusals.shift() ?? null } }
}
const words = (result: { content: unknown[] }): string => JSON.stringify(result.content)

describe('draw_living_hud', () => {
  it('draws three sheets of one drawing, saves them once and answers with the prefab\'s art', async () => {
    const { call, requests, generate, images } = setup()
    const result = await drawLivingHud(args, call, images)
    expect(generate).toHaveBeenCalledTimes(3)
    const prompts = generate.mock.calls.map(([request]) => request.prompt).join('\n')
    for (const part of [args.vessel, args.strip, args.eater, args.token, args.curtain, args.parcel, args.button]) expect(prompts).toContain(part)
    expect(requests.map((request) => request.type)).toEqual(['checkLivingSheet', 'checkLivingSheet', 'checkLivingSheet', 'saveLivingHud'])
    expect(new Set(requests.map((request) => request.drawing)).size).toBe(1)
    expect(String(requests[0].drawing)).toMatch(/^[\da-f]{8}$/)
    expect(result.content[0]).toEqual({ type: 'image', mimeType: 'image/jpeg', data: 'SMALL' })
    expect(words(result)).toContain(String(requests[0].drawing))
    expect(words(result)).not.toContain('SHEET')
  })

  it('draws again only the sheet that failed, with what was wrong', async () => {
    const { call, generate, images } = setup({ strips: [['The strip is too thick.']] })
    await drawLivingHud(args, call, images)
    expect(generate).toHaveBeenCalledTimes(4)
    expect(generate.mock.calls[3][0].prompt).toContain('- The strip is too thick.')
    expect(generate.mock.calls[3][0].prompt).toContain(args.curtain)
  })

  it('saves nothing when a sheet never passes, and points back to the kit', async () => {
    const { call, requests, generate, images } = setup({ end: [['No parcel.'], ['Still no parcel.']] })
    const result = await drawLivingHud(args, call, images)
    expect(generate).toHaveBeenCalledTimes(4)
    expect(requests.some((request) => request.type === 'saveLivingHud')).toBe(false)
    expect(words(result)).toMatch(/Nothing was saved\..*Still no parcel\..*hudKit/)
  })

  it('has the creator told about the day\'s limit or a model that is down', async () => {
    const spent = setup({}, ['No more today.', 'No more today.', 'No more today.'])
    expect(words(await drawLivingHud(args, spent.call, spent.images))).toMatch(/No more today\. In your reply tell the creator/)
    expect(spent.generate).not.toHaveBeenCalled()
    const down = setup()
    down.generate.mockRejectedValue(new Error('The image model is busy.'))
    expect(words(await drawLivingHud(args, down.call, down.images))).toContain('The image model is busy.')
    await expect(drawLivingHud(args, down.call, down.images, AbortSignal.abort())).rejects.toThrow('busy')
  })

  it('asks for room for its three sheets before the first, so a day with one left is not overspent', async () => {
    const { call, generate, images } = setup()
    const refusal = vi.fn(async (wanted = 1) => wanted > 1 ? 'Fewer than that are left.' : null)
    expect(words(await drawLivingHud(args, call, { ...images, refusal }))).toContain('Fewer than that are left.')
    expect(refusal).toHaveBeenCalledWith(3)
    expect(generate).not.toHaveBeenCalled()
  })

  it('refuses a brief with a part missing', async () => {
    const { call, images } = setup()
    await expect(drawLivingHud({ ...args, eater: '' }, call, images)).rejects.toThrow('eater')
    await expect(drawLivingHud({ ...args, text: 'brown' }, call, images)).rejects.toThrow('#RRGGBB')
  })
})
