import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'
import type { TurnRecord } from './session-log.ts'

it('replays a reviewed turn: the review\'s reads count at their size and are no model writer\'s build, and its notes are not what the browser sent', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'turn-limit-replay-'))
  try {
    const turn: TurnRecord = {
      turnId: 't', projectId: 'p', conversation: 'c', startedAt: '2026-12-03T10:00:00.000Z', endedAt: '2026-12-03T10:05:00.000Z', ms: 300_000,
      outcome: 'completed', prompt: '', toolCalls: 1, failedToolCalls: 0, builds: 0, failedBuilds: 0,
      steps: [
        { n: 1, tool: 'scene_request', thinkMs: 0, toolMs: 10, ok: true, chars: 100, counted: 100 },
        { n: 2, tool: 'scene_request', thinkMs: 0, toolMs: 10, ok: true, chars: 5_000, counted: 5_000, by: 'reviewer' }
      ]
    }
    const answered = {
      type: 'message', timestamp: '2026-12-03T10:00:05.000Z',
      message: { role: 'toolResult', toolName: 'scene_request', content: [{ type: 'text', text: 'a'.repeat(100) }, { type: 'text', text: `[Code review] ${'n'.repeat(286)}` }] }
    }
    await writeFile(join(dir, 'turns.jsonl'), `${JSON.stringify(turn)}\n`)
    await writeFile(join(dir, 'session.jsonl'), `${JSON.stringify(answered)}\n`)
    const script = fileURLToPath(new URL('../../scripts/turn-limit-replay.ts', import.meta.url))
    const { stdout } = await promisify(execFile)(process.execPath, [script, dir])
    const row = stdout.split('\n')[2].split('|').map((cell) => cell.trim())
    // counted before, passed it, pictures, previews, text read, never read, pictures only, counted now, at most, passes now
    expect(row.slice(3, 13)).toEqual(['5,100', 'no', '0 (0)', '0 (0)', '100', '5,000', '5,100', '5,100', '5,100', 'no'])
  } finally { await rm(dir, { recursive: true, force: true }) }
})
