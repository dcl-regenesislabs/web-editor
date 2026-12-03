import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { sceneText } from './code-review.ts'
import { recordedCalls, replayToReview, type ReplayKit } from './review-replay.ts'

const start = Date.parse('2026-12-02T20:00:00.000Z')
const at = (seconds: number) => new Date(start + seconds * 1000).toISOString()

// session.jsonl as pi writes it: the assistant's tool calls, then the answers, the page's text first
type Call = [seconds: number, tool: string, args: Record<string, unknown>, answer: string, failed?: boolean, added?: string]
function session(calls: Call[]): unknown[] {
  return [
    { type: 'session', timestamp: at(0) },
    ...calls.flatMap(([seconds, tool, args, answer, failed, added], index) => [
      { type: 'message', timestamp: at(seconds), message: { role: 'assistant', content: [{ type: 'toolCall', id: `call-${index}`, name: tool, arguments: args }] } },
      {
        type: 'message', timestamp: at(seconds + 0.5),
        message: {
          role: 'toolResult', toolCallId: `call-${index}`, toolName: tool, isError: failed === true,
          content: [{ type: 'text', text: answer }, ...added === undefined ? [] : [{ type: 'text', text: added }]]
        }
      }
    ])
  ]
}

const GAME = `import { game } from './runtime/game'\n${'// the shift\n'.repeat(80)}export const score = 0\n`
const HUD = `export function Hud() {\n${'  // the bar\n'.repeat(61)}}\n`
const KIT: Record<string, string> = {
  'custom/trigger_zone/ai.md': '# Trigger Zone\nFires when a player enters.',
  'custom/trigger_zone/scripts/trigger-zone.ts': 'constructor(public src: string, public entity: Entity, public fireWhen = "once", public exitDelay = 0) {}',
  'src/scripts/runtime/game.ts': 'export const game = {}\nconst hidden = 1\nexport function now() {}'
}
const kit: ReplayKit = {
  prefab: (slug) => slug === 'trigger-zone'
    ? { entities: [{ name: 'Trigger Zone', scale: { x: 4, y: 3, z: 4 }, components: ['TriggerArea'], scripts: ['custom/trigger_zone/scripts/trigger-zone.ts'] }] }
    : undefined,
  params: (source) => source.includes('fireWhen') ? { fireWhen: 'once', exitDelay: 0 } : {},
  file: (path) => KIT[path]
}

const CALLS: Call[] = [
  [1, 'write_file', { path: 'src/scripts/Game.ts', content: GAME, revision: null }, '{"path":"src/scripts/Game.ts","revision":"r1","created":true}'],
  [2, 'write_file', { path: 'src/scripts/Hud.tsx', content: HUD, revision: null }, '{"path":"src/scripts/Hud.tsx","revision":"r2","created":true}'],
  [3, 'build', {}, '{"ok":true}'],
  [4, 'edit_file', { path: 'src/scripts/Game.ts', old: 'score = 0', new: 'score = 10 // starts with ten points, one for each order of the first shift'.padEnd(150, '.') },
    '{"path":"src/scripts/Game.ts","revision":"r3","replaced":1}'],
  [5, 'build', {}, '{"ok":false,"errors":["Game.ts(3,1): error TS1005"]}'],
  [6, 'scene_request', {
    request: {
      type: 'batch', requests: [
        { type: 'sceneSettings', spawnPoints: [{ name: 'Start', position: { x: 4, y: 0, z: 4 } }] },
        { type: 'createEntity', name: 'Sweeper', components: { Transform: { position: { x: 25, y: 9, z: 7 }, rotation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 } } } },
        { type: 'placePrefab', slug: 'trigger-zone', name: 'Sweeper Hazard', parent: 'Sweeper', position: { x: 2, y: 0.5, z: 0 }, scale: { x: 7.6, y: 0.7, z: 0.6 }, params: { exitDelay: 0.1 } },
        { type: 'setComponent', to: 'Sweeper', component: 'Transform', patch: { position: { y: 50 } } }
      ]
    }
  }, JSON.stringify({ results: [
    { ok: true, result: { parcels: ['0,0', '1,0'], base: '0,0', spawnPoints: [{ name: 'Start', default: true, position: { x: 4, y: 0, z: 4 } }] } },
    { ok: true, result: { id: '512' } },
    { ok: true, result: { done: ['Placed Sweeper Hazard'] } },
    { ok: false, error: 'not applied' }
  ] })],
  [6.5, 'build_models', { style: 'Steel', models: [{ into: 'Sweeper', brief: 'A sweeper arm, 7 m long', triangles: 800 }] }, 'Building 1 model.'],
  [6.7, 'build', {}, '{"ok":true,"run":{"errors":[],"check":{"notRun":"The scene is playing. Run playtest stop, then build again.","playing":true}}}'],
  [6.8, 'playtest', { action: 'stop' }, '{"playing":false}'],
  [7, 'build', {}, '{"ok":true,"run":{"errors":[]}}', false, 'Playable checkpoint: the game runs.'],
  [8, 'write_file', { path: 'src/scripts/Later.ts', content: 'export {}', revision: null }, '{"path":"src/scripts/Later.ts","revision":"r4","created":true}']
]
const recording = session(CALLS)

describe('a recording replayed to its review', () => {
  it('stops at the first clean build with the game stopped after 2,000 characters of game source, with the files and scene of that moment', () => {
    const point = replayToReview(recordedCalls(recording), [0], kit)
    expect(point?.calledMs).toBe(7000)
    expect(point?.written).toBe(GAME.length + HUD.length + 150)
    expect(point?.input.files.map((file) => file.path)).toEqual(['src/scripts/Game.ts', 'src/scripts/Hud.tsx'])
    expect(point?.input.files[0].text).toContain('export const score = 10 // starts with ten points')
    expect(point?.input.guides).toEqual([{ path: 'custom/trigger_zone/ai.md', text: '# Trigger Zone\nFires when a player enters.' }])
    expect(point?.input.notes).toEqual([JSON.stringify({
      hits: ['src/scripts/runtime/game.ts:1: export const game = {}', 'src/scripts/runtime/game.ts:3: export function now() {}'], total: 2
    })])
    expect(sceneText(point?.scene ?? { entities: [] }).split('\n')).toEqual([
      'Scene limits: parcels 0,0 1,0, so x 0 to 32 m and z 0 to 16 m; y is up.',
      'Spawn point "Start" at 4 0 4.',
      '- "Sweeper" (id 512) — at 25 9 7 m — turned 0 90 0 degrees — has GltfContainer',
      '- "Sweeper Hazard" (id 513) — child of "Sweeper" — at 25 9.5 5 m — size 7.6 0.7 0.6 m — turned 0 90 0 degrees — has TriggerArea',
      '    script custom/trigger_zone/scripts/trigger-zone.ts — fireWhen: "once", exitDelay: 0.1'
    ])
  })

  it('counts the game source of the build\'s own turn only', () => {
    expect(replayToReview(recordedCalls(recording), [0, 3500], kit)).toBeUndefined()
  })

  it('prints what the recording names to the terminal without its control characters', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dcl-replay-'))
    try {
      const built = CALLS.findIndex(([seconds]) => seconds === 7)
      const placed: Call = [6.9, 'scene_request', { request: { type: 'placePrefab', slug: 'stove\u001b]0;owned\u0007' } }, '{}']
      await writeFile(join(dir, 'session.jsonl'), session([...CALLS.slice(0, built), placed, ...CALLS.slice(built)]).map((entry) => JSON.stringify(entry)).join('\n'))
      const script = fileURLToPath(new URL('../../scripts/review-replay.ts', import.meta.url))
      const { stdout } = await promisify(execFile)(process.execPath, [script, dir, '--dry', '--out', join(dir, 'out')])
      expect(stdout).toContain('note: no prefab stove?]0;owned? in the kit')
    } finally { await rm(dir, { recursive: true, force: true }) }
  }, 30_000)
})
