import { describe, expect, it, vi } from 'vitest'
import type { BrowserProject } from '../ai/tools'
import { automationWanted, createAutomation, type AutomationDeps } from './automation'

function project(): BrowserProject {
  const files = new Map<string, Uint8Array>([['src/index.ts', new TextEncoder().encode('const a = 1\n')]])
  return {
    files: () => files,
    write: vi.fn(async (path: string, bytes: Uint8Array) => {
      files.set(path, bytes)
    }),
    scene: vi.fn(async (request: unknown) => ({ placed: request })),
    view: vi.fn(),
    build: vi.fn(),
    playtest: vi.fn(async (request: Record<string, unknown>) => ({ ok: true, action: request.action })),
    turnEnded: vi.fn(async () => {})
  }
}

function automation(open: BrowserProject = project(), more: Partial<AutomationDeps> = {}) {
  return createAutomation({ tools: () => open, ready: () => true, flush: async () => true, move: vi.fn(), ...more })
}

describe('editor automation', () => {
  it('is wanted only when the page url has editorAutomation', () => {
    expect(automationWanted('?editor&editorAutomation')).toBe(true)
    expect(automationWanted('?editor&editor-features=advanced')).toBe(false)
  })

  it('runs an assistant tool on the open project and answers its JSON', async () => {
    const open = automation()
    const placed = await open.tool('scene_request', { request: { type: 'placePrefab', slug: 'leaderboard' } })
    expect(JSON.parse(placed)).toEqual({ placed: { type: 'placePrefab', slug: 'leaderboard' } })
    expect(JSON.parse(await open.tool('playtest', { action: 'start' }))).toEqual({ ok: true, action: 'start' })
  })

  it('lets an edit through after a read, as one conversation', async () => {
    const open = project()
    const run = automation(open)
    await run.tool('read_file', { path: 'src/index.ts' })
    await run.tool('edit_file', { path: 'src/index.ts', old: 'a = 1', new: 'a = 2' })
    expect(new TextDecoder().decode(open.files().get('src/index.ts'))).toBe('const a = 2\n')
  })

  it('runs one call at a time, a failed one included', async () => {
    const order: string[] = []
    let release = (): void => {}
    const open = project()
    open.scene = vi.fn(async () => {
      order.push('scene starts')
      await new Promise<void>((resolve) => { release = resolve })
      order.push('scene ends')
      throw new Error('refused')
    })
    open.playtest = vi.fn(async () => {
      order.push('playtest')
      return { ok: true }
    })
    const run = automation(open)
    const first = run.tool('scene_request', { request: { type: 'outline' } })
    const second = run.tool('playtest', { action: 'status' })
    await vi.waitFor(() => expect(order).toEqual(['scene starts']))
    release()
    await expect(first).rejects.toThrow('refused')
    await second
    expect(order).toEqual(['scene starts', 'scene ends', 'playtest'])
  })

  it('gives up on a call past the assistant\'s deadline for it', async () => {
    vi.useFakeTimers()
    try {
      const open = project()
      open.playtest = vi.fn(() => new Promise<never>(() => {}))
      const pending = automation(open).tool('playtest', { action: 'wait', durationMs: 1000 })
      const failed = expect(pending).rejects.toThrow('The playtest did not answer within')
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      await failed
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves the tools the assistant gives no deadline without one', async () => {
    vi.useFakeTimers()
    try {
      const open = project()
      let answer = (_: unknown): void => {}
      open.uiLayout = vi.fn(() => new Promise((resolve) => { answer = resolve }))
      const pending = automation(open).tool('mobile_check', {})
      await vi.advanceTimersByTimeAsync(30 * 60_000)
      answer({ passed: true })
      expect(JSON.parse(await pending)).toEqual({ passed: true })
    } finally {
      vi.useRealTimers()
    }
  })

  it('ends like an assistant turn: leaves a mobile playtest', async () => {
    const open = project()
    await automation(open).finish()
    expect(open.turnEnded).toHaveBeenCalledOnce()
  })

  it('refuses a name that is no assistant tool', async () => {
    await expect(automation().tool('eval', {})).rejects.toThrow('No assistant tool is called "eval"')
  })

  it('moves the player with the camera on the aim point', async () => {
    const move = vi.fn(async () => undefined)
    const run = automation(project(), { ready: () => false, move })
    expect(run.ready()).toBe(false)
    await run.aim({ x: 8, y: 0, z: 4 }, { x: 8, y: 1.2, z: 12 })
    expect(move).toHaveBeenCalledWith([8, 0, 4, 8, 1.2, 12])
    await expect(run.aim({ x: 8, y: Number.NaN, z: 4 }, { x: 0, y: 0, z: 0 })).rejects.toThrow('from needs finite x, y and z.')
  })
})
