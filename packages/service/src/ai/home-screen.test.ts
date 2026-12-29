import { describe, expect, it, vi } from 'vitest'
import { object } from '../../../contract/src/assistant.ts'
import type { ImageProvider } from './images.ts'
import type { BrowserCall } from './types.ts'
import { drawHomeScreen } from './home-screen.ts'

const args = { theme: 'a sunken ghost ship', finish: 'Painted', title: 'Galeón Maldito', background: 'a wreck on the sea bed', letters: 'carved driftwood', hero: 'a ghost captain', friend: 'a skeleton cabin boy',
  button: 'a brass bound plank', drift: 'up', text: '#FFE9B8' }

function setup(problems: Record<string, string[][]> = {}) {
  const requests: Array<Record<string, unknown>> = []
  const call: BrowserCall = async (_tool, input) => {
    const request = object(input.request) ? input.request : {}
    requests.push(request)
    if (request.type === 'checkHomeSheet') return JSON.stringify({ problems: problems[String(request.sheet)]?.shift() ?? [] })
    return JSON.stringify({ art: { drawing: request.drawing, drift: request.drift }, preview: 'SMALL' })
  }
  const generate = vi.fn<ImageProvider['generate']>(async () => ({ mimeType: 'image/png', data: 'SHEET' }))
  return { call, requests, generate, images: { generate, refusal: async () => null } }
}
const words = (result: { content: unknown[] }): string => JSON.stringify(result.content)

describe('draw_home_screen', () => {
  it('draws three sheets, saves them once and has the logo\'s spelling read', async () => {
    const { call, requests, generate, images } = setup()
    const result = await drawHomeScreen(args, call, images)
    expect(generate).toHaveBeenCalledTimes(3)
    const prompts = generate.mock.calls.map(([request]) => request.prompt)
    for (const part of [args.background, args.letters, args.hero, args.friend, args.button]) expect(prompts.join('\n')).toContain(part)
    expect(prompts.filter((prompt) => prompt.includes('spelled exactly "Galeón Maldito"'))).toHaveLength(1)
    // only what is cut out has a magenta backdrop
    expect(prompts.filter((prompt) => prompt.includes('#FF00FF'))).toHaveLength(2)
    expect(requests.map((request) => request.type)).toEqual(['checkHomeSheet', 'checkHomeSheet', 'checkHomeSheet', 'saveHomeScreen'])
    expect(new Set(requests.map((request) => request.drawing)).size).toBe(1)
    expect(words(result)).toMatch(/letter by letter.*Galeón Maldito/)
    expect(words(result)).not.toContain('SHEET')
  })

  it('draws again only the sheet that failed, and saves nothing when it fails twice', async () => {
    const once = setup({ cast: [['The button is too tall.']] })
    await drawHomeScreen(args, once.call, once.images)
    expect(once.generate).toHaveBeenCalledTimes(4)
    expect(once.generate.mock.calls[3][0].prompt).toContain('- The button is too tall.')
    const twice = setup({ logo: [['No logo.'], ['Still no logo.']] })
    expect(words(await drawHomeScreen(args, twice.call, twice.images))).toMatch(/Nothing was saved\..*Still no logo\./)
    expect(twice.requests.some((request) => request.type === 'saveHomeScreen')).toBe(false)
  })

  it('refuses a brief with a part missing', async () => {
    const { call, images } = setup()
    await expect(drawHomeScreen({ ...args, title: '' }, call, images)).rejects.toThrow('title')
    await expect(drawHomeScreen({ ...args, text: 'cream' }, call, images)).rejects.toThrow('#RRGGBB')
  })
})
