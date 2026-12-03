import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, it } from 'vitest'

const start = Date.parse('2026-12-02T20:00:00.000Z')
const at = (seconds: number) => new Date(start + seconds * 1000).toISOString()

// session.jsonl as pi writes it: each tool call, then the page's answer
function session(calls: Array<[tool: string, args: Record<string, unknown>, answer: string]>): string {
  return [
    { type: 'session', timestamp: at(0) },
    ...calls.flatMap(([tool, args, answer], index) => [
      { type: 'message', timestamp: at(index + 1), message: { role: 'assistant', content: [{ type: 'toolCall', id: `call-${index}`, name: tool, arguments: args }] } },
      {
        type: 'message', timestamp: at(index + 1.5),
        message: { role: 'toolResult', toolCallId: `call-${index}`, toolName: tool, isError: false, content: [{ type: 'text', text: answer }] }
      }
    ])
  ].map((entry) => JSON.stringify(entry)).join('\n')
}

it('prints what the recording names to the terminal without its control characters', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dcl-replay-'))
  try {
    const game = `export const score = 0\n${'// the shift\n'.repeat(160)}`
    await writeFile(join(dir, 'session.jsonl'), session([
      ['write_file', { path: 'src/scripts/Game.ts', content: game, revision: null }, '{"path":"src/scripts/Game.ts","revision":"r1","created":true}'],
      ['scene_request', { request: { type: 'placePrefab', slug: 'stove\u001b]0;owned\u0007' } }, '{}'],
      ['build', {}, '{"ok":true,"run":{"errors":[]}}']
    ]))
    const script = fileURLToPath(new URL('review-replay.ts', import.meta.url))
    const { stdout } = await promisify(execFile)(process.execPath, [script, dir, '--dry', '--out', join(dir, 'out')])
    expect(stdout).toContain('note: no prefab stove?]0;owned? in the kit')
  } finally { await rm(dir, { recursive: true, force: true }) }
}, 30_000)
