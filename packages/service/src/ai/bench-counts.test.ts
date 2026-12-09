import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { describe, expect, it } from 'vitest'
import { countRecording, countsTable } from './bench-counts.ts'
import { sanitizeTranscript, sanitizeTurns } from './bench-sanitize.ts'
import type { TurnRecord } from './session-log.ts'

const WALLET = `0x${'ab12'.repeat(10)}`
const at = (seconds: number): string => new Date(Date.UTC(2026, 0, 1) + seconds * 1000).toISOString()

function turn(startS: number, endS: number, tools: string[], over: Partial<TurnRecord> = {}): TurnRecord {
  return {
    turnId: 'private-turn', projectId: 'my-scene', conversation: 'c', startedAt: at(startS), endedAt: at(endS), ms: (endS - startS) * 1000,
    outcome: 'completed', prompt: 'a creator wrote this', steps: tools.map((tool, n) => ({ n, tool, thinkMs: 0, toolMs: 0, ok: true, chars: 0 })),
    toolCalls: tools.length, failedToolCalls: 0, builds: 0, failedBuilds: 0,
    usage: { cost: 0, tokens: { input: 0, output: 1000, cacheRead: 0, cacheWrite: 0 }, calls: 1, unreported: 0 },
    ...over
  }
}

const say = (seconds: number, output: number, content: unknown[]) =>
  ({ type: 'message', timestamp: at(seconds), message: { role: 'assistant', usage: { output }, content } })
const call = (id: string, name: string, args: unknown = {}) => ({ type: 'toolCall', id, name, arguments: args })
const answer = (seconds: number, id: string, result: unknown, extra: { isError?: boolean; images?: number } = {}) => ({
  type: 'message', timestamp: at(seconds),
  message: { role: 'toolResult', toolCallId: id, isError: extra.isError === true, content: [
    ...Array.from({ length: extra.images ?? 0 }, () => ({ type: 'image', mimeType: 'image/jpeg', data: 'c2NyZWVuc2hvdA==' })),
    { type: 'text', text: typeof result === 'string' ? result : JSON.stringify(result) }
  ] }
})

// a plan question that only reads the scene, the build, then a follow-up that scores: three turns in one transcript
const turns = [
  turn(0, 10, ['scene_request']),
  turn(20, 120, ['scene_request', 'playtest', 'mobile_check', 'compaction'], { usage: { cost: 0, tokens: { input: 0, output: 1000, cacheRead: 0, cacheWrite: 0 }, calls: 3, unreported: 0 } }),
  turn(200, 260, ['playtest'], { firstTextMs: 4000 })
]
const transcript = [
  { type: 'session', timestamp: at(0), cwd: '/Users/someone/checkout' },
  say(3, 20, [call('o', 'scene_request', { request: { type: 'outline' } })]),
  answer(4, 'o', { total: 0, lines: [] }),
  say(5, 30, [{ type: 'text', text: 'Shall I build it this way?' }]),
  say(40, 300, [call('a', 'scene_request', { request: { type: 'batch', requests: [{ type: 'findModels' }, { type: 'createEntity' }, { type: 'check' }] } })]),
  answer(50, 'a', { results: [{ ok: true, result: {} }, { ok: true, result: { id: '512' } }, { ok: true, result: { findings: [{ level: 'warning', title: 'x' }, { level: 'blocker' }] } }] }),
  say(60, 200, [{ type: 'text', text: 'Stations are in.' }, call('b', 'playtest', { action: 'steps', steps: [{ action: 'wait', durationMs: 9000 }] }), call('c', 'playtest', { action: 'steps', steps: [{ action: 'start' }] })]),
  answer(61, 'b', 'Validation failed for tool "playtest"', { isError: true }),
  answer(70, 'c', { ok: false, error: `carry is {"who":"${WALLET}"}`, game: { state: { kitchen: { served: 0 }, players: { [WALLET]: 3 } } } }, { images: 1 }),
  { type: 'compaction', timestamp: at(80), summary: 'the creator asked for a kitchen', usage: { output: 100 } },
  say(90, 150, [call('d', 'mobile_check'), call('e', 'mobile_check')]),
  answer(95, 'd', { passed: false, issues: [{ rule: 'C2', detail: 'x' }, { rule: 'U1' }, { rule: 'C2' }] }, { images: 2 }),
  answer(99, 'e', { passed: true, issues: [] }, { images: 2 }),
  say(210, 80, [{ type: 'text', text: 'Added the dance.' }, call('f', 'playtest', { action: 'steps', steps: [{ action: 'start' }] })]),
  answer(230, 'f', { ok: true, game: { state: { Alice: { served: 2 } } } }, { images: 1 })
]

describe('the benchmark counts', () => {
  it('counts each turn from the transcript entries written during it', () => {
    const [plan, build, followUp] = countRecording(turns, transcript)
    expect(plan).toMatchObject({ building: false, firstSceneChangeS: null, firstTextS: 5, firstTextRecorded: false, left: null })
    expect(build).toMatchObject({
      building: true, seconds: 100, firstSceneChangeS: 30, firstTextS: 40, firstScoredS: null,
      playScripts: { run: 2, failed: 2, refused: 1 },
      phoneChecks: { run: 2, failed: 1, firstPassed: false, firstFailureRules: ['C2', 'U1'] },
      output: { total: 1000, coordinator: 650, compaction: 100, writers: 250 },
      pictures: { view: 0, playtest: 1, phone: 4 }, compactions: 1, left: { blockers: 1, warnings: 1 }
    })
    expect(followUp).toMatchObject({ building: false, firstTextS: 4, firstTextRecorded: true, firstScoredS: 30, playScripts: { run: 1, failed: 0, refused: 0 } })
    expect(countsTable([{ name: 'a', turns: [plan, build, followUp] }])).toContain('First scored: never in 1')
  })

  it('takes the warnings left from the scene check a build answered, the last one run', () => {
    const built = (blockers: number, warnings: number) => ({ ok: true, diagnostics: [], run: { errors: [], serverErrors: [], check: {
      blockers: Array.from({ length: blockers }, () => ({ title: 'b', detail: 'b' })), warnings: Array.from({ length: warnings }, () => ({ title: 'w', detail: 'w' }))
    } } })
    const game = [turn(0, 60, ['build', 'build', 'build'])]
    const builds = [
      say(1, 10, [call('b1', 'build')]), answer(5, 'b1', built(1, 3)),
      say(6, 10, [call('b2', 'build')]), answer(9, 'b2', built(0, 2)),
      say(10, 10, [call('b3', 'build')]), answer(14, 'b3', { ok: true, diagnostics: [], run: { errors: [], serverErrors: [], check: { notRun: 'The scene is playing.' } } })
    ]
    expect(countRecording(game, builds)[0].left).toEqual({ blockers: 0, warnings: 2 })
  })

  it('finds the loop by the counter a prompt names', () => {
    const relay = [turn(0, 60, ['playtest'])]
    const played = [say(1, 10, [call('p', 'playtest', { action: 'status' })]), answer(9, 'p', { game: { state: { relay: { shrinesLit: 1 } } } })]
    expect(countRecording(relay, played)[0].firstScoredS).toBeNull()
    expect(countRecording(relay, played, { scored: ['shrinesLit'] })[0].firstScoredS).toBe(9)
  })

  it('keeps the counts and nothing a creator typed, owned or saw when a recording is sanitised', () => {
    const cleanTurns = sanitizeTurns(turns)
    const clean = sanitizeTranscript(transcript)
    expect(countRecording(cleanTurns, clean)).toEqual(countRecording(turns, transcript))
    expect(sanitizeTurns([turn(0, 1, [], { steps: [{ n: 1, tool: 'view', thinkMs: 0, toolMs: 0, ok: true, chars: 90_000, counted: 3_060 }] })])[0].steps)
      .toEqual([{ n: 1, tool: 'view', thinkMs: 0, toolMs: 0, ok: true, chars: 90_000, counted: 3_060 }])
    expect(sanitizeTurns([turn(0, 1, [], { limit: 'reading' }), turn(1, 2, []), turn(2, 3, [], { limit: 'review' })]).map(({ limit }) => limit)).toEqual(['reading', undefined, 'review'])
    const text = JSON.stringify([cleanTurns, clean])
    for (const secret of [WALLET, 'someone', 'creator', 'Alice', 'kitchen', 'my-scene', 'private-turn', 'c2NyZWVuc2hvdA', 'Stations', 'Validation']) expect(text).not.toContain(secret)
  })

  it('prints the committed kitchen run as the script does', async () => {
    const script = fileURLToPath(new URL('../../scripts/bench-counts.ts', import.meta.url))
    const fixture = fileURLToPath(new URL('../../../../docs/bench/fixtures', import.meta.url))
    const { stdout } = await promisify(execFile)(process.execPath, [script, fixture])
    const row = stdout.split('\n').find((line) => line.startsWith('| co-op-kitchen |'))?.split('|').map((cell) => cell.trim())
    expect(row?.slice(2)).toEqual(['1 (build)', 'completed', '571', '85', '≤90', '424', '4 of 5 (1)', '2 of 3', 'L5 U1 C2',
      '98514', '49887', '48627', '0', '0', '2/4/8', '0', '2', '-', ''])
    expect(stdout).toContain('Phone checks failed: 2 of 3; the first check passed in 0 of 1')
  })

  it('counts the code review beside a turn, its tokens apart from the writers\' and what it cost the turn\'s end, and keeps only its numbers and rule ids when sanitised', () => {
    const reviewed = turn(0, 300, ['write_file', 'build'], {
      usage: { cost: 0, tokens: { input: 0, output: 5000, cacheRead: 0, cacheWrite: 0 }, calls: 4, unreported: 0 },
      steps: [
        { n: 1, tool: 'write_file', thinkMs: 900, toolMs: 20, ok: true, chars: 40 },
        { n: 2, tool: 'scene_request', thinkMs: 0, toolMs: 40, ok: true, chars: 900, by: 'reviewer', waitMs: 15 },
        { n: 3, tool: 'edit_file', thinkMs: 0, toolMs: 30, ok: true, chars: 50, by: 'apply' }
      ],
      review: {
        mode: 'on', outcome: 'done', checklist: 2, startedMs: 120_000, ms: 95_000, slotWaitMs: 10, endWaitMs: 12_000, writersAtStart: 1,
        inputs: { files: 3, lines: 400, chars: 15_000, scene: true, guides: 2, notes: 0, missing: ['scene.json, for the parcels: /Users/someone/kitchen'] },
        usage: { cost: 0.4, input: 30_000, output: 1200, cacheRead: 0, cacheWrite: 0 },
        checked: ['refusal_leaves_play_open', 'names_exist'],
        findings: [
          { id: 'F1', rule: 'refusal_leaves_play_open', severity: 'breaks', path: 'src/kitchen.ts', lines: '10-14', basis: 'none', state: 'applied', kept: true, deliveredMs: 216_000, decidedMs: 230_000 },
          { id: 'F2', rule: 'names_exist', severity: 'polish', path: 'src/hud.ts', lines: '3', state: 'skipped', why: 'Alice asked for it', deliveredMs: 216_000, decidedMs: 230_000 },
          { id: 'Q1', rule: 'refusal_leaves_play_open', state: 'question', deliveredMs: 216_000 },
          { rule: 'maria_lopez_birthday', severity: 'breaks', state: 'invalid', text: 'FINDING\nrule: maria_lopez_birthday\nwhere: the Stations board' }
        ],
        linesAfterReview: 12, buildAfterApply: 'clean', sentBack: true
      }
    })
    const built = [say(1, 1000, [call('w', 'write_file')]), answer(2, 'w', { ok: true }), say(3, 800, [call('b', 'build')]), answer(5, 'b', { ok: true })]
    const [counts] = countRecording([reviewed], built)
    expect(counts.output).toEqual({ total: 5000, coordinator: 1800, compaction: 0, writers: 2000, reviewer: 1200 })
    expect(counts.review).toEqual({
      outcome: 'done', seconds: 95, answeredS: 215, endWaitS: 12, sentBack: true, found: 2, applied: 1, kept: 1, skipped: 1,
      rules: ['refusal_leaves_play_open', 'names_exist']
    })
    const table = countsTable([{ name: 'a', turns: [counts] }])
    expect(table).toContain('| 2000 | 1200 | 0 |')
    expect(table).toContain('| done at 215 s: 2 found, 1 applied (1 kept), 1 skipped; waited 12 s at the end; sent back; refusal_leaves_play_open names_exist |')
    expect(table).toContain('Code reviews done: 1 of 1; 2 found, 1 applied (1 kept), 1 skipped; 12 s waited at turn ends; sent back in 1 of 1')

    const clean = sanitizeTurns([reviewed])
    expect(countRecording(clean, sanitizeTranscript(built))).toEqual(countRecording([reviewed], built))
    expect(clean[0].steps.map((step) => [step.by, step.waitMs])).toEqual([[undefined, undefined], ['reviewer', 15], ['apply', undefined]])
    expect(clean[0].review).toEqual({
      mode: 'on', outcome: 'done', checklist: 2, startedMs: 120_000, ms: 95_000, slotWaitMs: 10, endWaitMs: 12_000, writersAtStart: 1,
      inputs: { files: 3, lines: 400, chars: 15_000, scene: true, guides: 2, notes: 0, missing: [''] },
      usage: { cost: 0.4, input: 30_000, output: 1200, cacheRead: 0, cacheWrite: 0 },
      checked: ['refusal_leaves_play_open', 'names_exist'],
      findings: [
        { id: 'F1', rule: 'refusal_leaves_play_open', severity: 'breaks', state: 'applied', kept: true, deliveredMs: 216_000, decidedMs: 230_000 },
        { id: 'F2', rule: 'names_exist', severity: 'polish', state: 'skipped', deliveredMs: 216_000, decidedMs: 230_000 },
        { id: 'Q1', rule: 'refusal_leaves_play_open', state: 'question', deliveredMs: 216_000 },
        { rule: '', severity: 'breaks', state: 'invalid' }
      ],
      linesAfterReview: 12, buildAfterApply: 'clean', sentBack: true
    })
    const text = JSON.stringify(clean)
    for (const secret of ['src/', 'scene.json', 'someone', 'kitchen', 'Alice', 'Stations', 'maria', '10-14']) expect(text).not.toContain(secret)
  })

  it('reads a tool\'s own answer when a model builds report or the code review\'s notes follow it in the same result', () => {
    const checked = [turn(0, 60, ['mobile_check'])]
    const result = answer(9, 'm', { passed: true, issues: [] }, { images: 1 })
    result.message.content.push({ type: 'text', text: '[Model builds finished]\n- "stove": built' },
      { type: 'text', text: '[Code review] Notes from a second reader of this turn\'s code, who did not run the game.\n\nF1 breaks — a refused action leaves the game blocked' })
    const recorded = [say(1, 10, [call('m', 'mobile_check')]), result]
    const passed = { run: 1, failed: 0, firstPassed: true, firstFailureRules: [] }
    expect(countRecording(checked, recorded)[0].phoneChecks).toEqual(passed)
    expect(countRecording(sanitizeTurns(checked), sanitizeTranscript(recorded))[0].phoneChecks).toEqual(passed)
  })
})
