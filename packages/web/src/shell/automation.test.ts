import { describe, expect, it, vi } from 'vitest'
import type { BrowserProject } from '../ai/tools'
import { automationWanted, createAutomation } from './automation'

function project(): BrowserProject {
  return {
    files: () => new Map(),
    write: vi.fn(),
    scene: vi.fn(async (request: unknown) => ({ placed: request })),
    view: vi.fn(),
    build: vi.fn(),
    playtest: vi.fn(async (request: Record<string, unknown>) => ({ ok: true, action: request.action }))
  }
}

describe('editor automation', () => {
  it('is wanted only when the page url has editorAutomation', () => {
    expect(automationWanted('?editor&editorAutomation')).toBe(true)
    expect(automationWanted('?editor&editor-features=advanced')).toBe(false)
  })

  it('runs an assistant tool on the open project and answers its JSON', async () => {
    const open = project()
    const automation = createAutomation({ tools: () => open, ready: () => true, move: vi.fn() })
    const placed = await automation.tool('scene_request', { request: { type: 'placePrefab', slug: 'leaderboard' } })
    expect(JSON.parse(placed)).toEqual({ placed: { type: 'placePrefab', slug: 'leaderboard' } })
    expect(JSON.parse(await automation.tool('playtest', { action: 'start' }))).toEqual({ ok: true, action: 'start' })
  })

  it('refuses a name that is no assistant tool', async () => {
    await expect(createAutomation({ tools: project, ready: () => true, move: vi.fn() }).tool('eval', {})).rejects.toThrow('No assistant tool is called "eval"')
  })

  it('moves the player with the camera on the aim point', async () => {
    const move = vi.fn(async () => undefined)
    const automation = createAutomation({ tools: project, ready: () => false, move })
    expect(automation.ready()).toBe(false)
    await automation.aim({ x: 8, y: 0, z: 4 }, { x: 8, y: 1.2, z: 12 })
    expect(move).toHaveBeenCalledWith([8, 0, 4, 8, 1.2, 12])
    await expect(automation.aim({ x: 8, y: Number.NaN, z: 4 }, { x: 0, y: 0, z: 0 })).rejects.toThrow('from needs finite x, y and z.')
  })
})
