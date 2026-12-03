import { describe, expect, it } from 'vitest'
import {
  loadChecklist, readChecklist, reportText, reviewRequest, runReview, sceneText,
  type Checklist, type EarlierReviews, type SourceFile
} from './code-review.ts'

const rule =(id: string) => ({ id, title: `${id} title`, ask: `${id} ask`, look: `${id} look`, needs: [], from: `${id} from` })
const checklist: Checklist = {
  version: 1,
  rules: [rule('refusal_leaves_play_open'), rule('several_players'), rule('names_exist')],
  leaveToMachines: [{ what: 'Pictures show what is visible.', from: 'a recording' }]
}

describe('the checklist', () => {
  it('refuses a hyphenated id, a repeated one and a rule without its source', () => {
    const file = (rules: unknown[]) => JSON.stringify({ version: 1, rules, leaveToMachines: [] })
    expect(() => loadChecklist(file([rule('refusal-leaves-play-open')]))).toThrow('lowercase words')
    expect(() => loadChecklist(file([rule('names_exist'), rule('names_exist')]))).toThrow('twice')
    expect(() => loadChecklist(file([{ ...rule('names_exist'), from: '' }]))).toThrow('from')
    expect(loadChecklist(file([rule('names_exist')])).rules[0].look).toBe('names_exist look')
  })
})

describe('the review request', () => {
  it('holds every file with numbered lines, the scene, the guides, the game API and each rule\'s ask and look, never a source', async () => {
    const real = await readChecklist()
    const request = reviewRequest(real, {
      files: [{ path: 'src/scripts/Kitchen.ts', text: 'const a = 1\nconst b = 2' }],
      guides: [{ path: 'custom/work_station/ai.md', text: 'An occupied station refuses a second item.' }],
      notes: ['{"path":"src/scripts/runtime/carry.ts","lines":"1| export function giveItem"}'],
      scene: '- "Serving Window" (id 532) — at 21.3 0 16 m — size 1 1 1 m',
      missing: ['src/hud.tsx: over the limit']
    })
    expect(request).toContain('<file path="src/scripts/Kitchen.ts" lines="2">\n1| const a = 1\n2| const b = 2\n</file>')
    expect(request).toContain('- "Serving Window" (id 532)')
    expect(request).toContain('An occupied station refuses a second item.')
    expect(request).toContain('export function giveItem')
    expect(request).toContain('- src/hud.tsx: over the limit')
    // cut from the assistant's prompt between its game API heading and the next one
    expect(request).toContain('<game_api>\nThe game API, as the assistant was told it.\nMULTIPLAYER — the game API:')
    expect(request).not.toContain('TRIGGER AREAS —')
    for (const entry of real.rules) {
      expect(request).toContain(entry.ask)
      expect(request).toContain(entry.look)
      expect(request).not.toContain(entry.from)
    }
    for (const entry of real.leaveToMachines) {
      expect(request).toContain(entry.what)
      expect(request).not.toContain(entry.from)
    }
  })
})

const kitchen: SourceFile = {
  path: 'src/scripts/Kitchen.ts',
  text: [
    'function reject(player: string) {',
    '  toast(player, "refused")',
    '  return',
    '}',
    'function serve(player: string) {',
    '  takeFromStation("Serving Window")',
    '  toast(player, "served")',
    '}'
  ].join('\n')
}

const REPLY = `CHECKED: refusal_leaves_play_open, several_players, names_exist, not_a_rule
FINDING
rule: refusal_leaves_play_open
severity: breaks
where: src/scripts/Kitchen.ts:1-4
player: A refused dish stays on the window and every later delivery is refused.
basis: guide custom/work_station/ai.md
EDIT src/scripts/Kitchen.ts
<<<<<<< OLD
  toast(player, "refused")
  return
=======
  toast(player, "refused, take it back")
  takeFromStation("Serving Window")
  return
>>>>>>> NEW
EDIT src/scripts/Kitchen.ts
<<<<<<< OLD
  takeFromStation("Serving Window")
  return
=======
  takeFromStation("Serving Window")
  giveItem(player)
  return
>>>>>>> NEW
END
FINDING
rule: several_players
severity: misleads
where: src/scripts/Kitchen.ts:5-8
player: Whether any cook may serve for the team is the designer's choice.
basis: none
END
QUESTION
rule: several_players
where: src/scripts/Kitchen.ts:5
ask: Should a second cook be able to restart the shift?
END
WAITING
rule: names_exist
where: src/scripts/Kitchen.ts:6
note: Serving Window B
END
FINDING
rule: names_exist
severity: polish
where: src/scripts/Kitchen.ts:7
player: The served toast never names the dish.`

const usage = { cost: 0.5, input: 30_000, output: 4_000, cacheRead: 0, cacheWrite: 0 }
const reviewOf = (reply: string, files: SourceFile[] = [kitchen], earlier?: EarlierReviews) => runReview({
  write: async () => ({ text: reply, usage }), checklist: async () => checklist, input: { files, guides: [], notes: [], missing: [] },
  signal: new AbortController().signal, earlier
})

describe('reading the reply', () => {
  it('keeps what cannot be checked as invalid, with its text and the reason', async () => {
    const finding = (fields: string, edit = '') => `FINDING\nrule: refusal_leaves_play_open\nseverity: breaks\nwhere: src/scripts/Kitchen.ts:1\n${fields}${edit}\nEND`
    const edit = (path: string, old: string, next = 'x') => `\nEDIT ${path}\n<<<<<<< OLD\n${old}\n=======\n${next}\n>>>>>>> NEW`
    const replies = [
      finding('player: p', edit('src/scripts/Kitchen.ts', 'not there')),
      finding('player: p', edit('src/scripts/Kitchen.ts', '  toast(player, ')),
      finding('player: p', edit('src/scripts/Kitchen.ts', 'function reject(player: string) {', Array.from({ length: 61 }, () => 'line').join('\n'))),
      finding('player: p', edit('src/scripts/Other.ts', 'a')),
      finding('player: p', edit('src/scripts/runtime/game.ts', 'export')),
      'FINDING\nrule: made_up\nseverity: breaks\nwhere: src/scripts/Kitchen.ts:1\nplayer: p\nEND',
      'FINDING\nrule: names_exist\nseverity: severe\nwhere: src/scripts/Kitchen.ts:1\nplayer: p\nEND',
      finding('player: p', '\nEDIT src/scripts/\u001b]0;owned\u0007Kitchen.ts'),
      finding('player: p', '\nEDIT src/scripts/Kitchen.ts\n<<<<<<< OLD\n  return')
    ]
    const results = (await reviewOf(replies.join('\n'), [kitchen, { path: 'src/scripts/runtime/game.ts', text: 'export const game = {}' }])).findings
    expect(results.map((result) => [result.state, result.problem])).toEqual([
      ['invalid', 'edit 1: old text not found'],
      ['invalid', 'edit 1: old text found 2 times'],
      ['invalid', 'edit 1: new text over 60 lines or 4000 characters'],
      ['invalid', 'edit 1: not one of the files given'],
      ['invalid', 'edit 1: not a file the assistant may write'],
      ['invalid', 'no checklist rule is called made_up'],
      ['invalid', 'no severity of breaks, misleads or polish'],
      ['invalid', 'the edit of src/scripts/ ]0;owned Kitchen.ts has no OLD block'],
      ['invalid', 'the edit of src/scripts/Kitchen.ts was left open']
    ])
    expect(results[0].text).toContain('not there')
  })

  it('caps findings at ten and questions at three, the rest invalid', async () => {
    const blocks = [
      ...Array.from({ length: 11 }, (_, index) => `FINDING\nrule: names_exist\nseverity: polish\nwhere: src/scripts/Kitchen.ts:${index + 1}\nplayer: p${index}\nEND`),
      ...Array.from({ length: 4 }, (_, index) => `QUESTION\nrule: several_players\nwhere: src/scripts/Kitchen.ts:1\nask: q${index}\nEND`)
    ]
    const states = (await reviewOf(blocks.join('\n'))).findings.map((result) => result.problem ?? result.id)
    expect(states).toEqual(['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'over 10 findings', 'Q1', 'Q2', 'Q3', 'over 3 questions'])
  })

  it('counts ids on from earlier reviews and does not offer a delivered finding again', async () => {
    const earlier = { findings: 2, questions: 1, delivered: [{ rule: 'refusal_leaves_play_open', old: '  toast(player, "refused")\n  return' }] }
    const results = (await reviewOf(REPLY, [kitchen], earlier)).findings
    expect(results.map((result) => [result.state, result.id])).toEqual([
      ['repeat', undefined], ['ready', 'F3'], ['question', 'Q2'], ['waiting', undefined], ['ready', 'F4']
    ])
  })
})

describe('the report', () => {
  it('lists the most harmful first and leaves out what does not fit in 16,000 characters', async () => {
    const big = Array.from({ length: 30 }, (_, index) => `  line ${index} ${'x'.repeat(90)}`).join('\n')
    const finding = (severity: string, rule: string, edits: number) => `FINDING\nrule: ${rule}\nseverity: ${severity}\nwhere: src/big.ts:1\nplayer: p\n` +
      Array.from({ length: edits }, (_, index) => `EDIT src/big.ts\n<<<<<<< OLD\nmark ${severity} ${index}\n=======\n${big}\n>>>>>>> NEW`).join('\n') + '\nEND'
    const file = { path: 'src/big.ts', text: ['polish', 'misleads', 'breaks'].flatMap((severity) => [0, 1, 2].map((index) => `mark ${severity} ${index}`)).join('\n') }
    const reply = [finding('polish', 'names_exist', 3), finding('misleads', 'several_players', 3), 'QUESTION\nrule: several_players\nwhere: src/big.ts:1\nask: who restarts?\nEND',
      finding('breaks', 'refusal_leaves_play_open', 1)].join('\n')
    const report = reportText((await reviewOf(reply, [file])).findings, checklist)
    expect(report.offered).toEqual(['F3', 'F2'])
    expect(report.notOffered).toEqual(['F1', 'Q1'])
    expect(report.text.length).toBeLessThanOrEqual(16_000)
    expect(report.text.indexOf('F3 breaks — refusal_leaves_play_open title')).toBeLessThan(report.text.indexOf('F2 misleads — several_players title'))
  })
})

describe('the scene the reviewer reads', () => {
  it('places a child in the world through its turned parent, and names the parent and the scene limits', () => {
    const half = Math.SQRT1_2
    const text = sceneText({
      entities: [
        { id: '1', name: 'Sweeper', position: { x: 25, y: 9, z: 7 }, rotation: { x: 0, y: half, z: 0, w: half }, components: [],
          scripts: [{ path: 'src/scripts/Spinner.ts', params: { degreesPerSecond: 55 } }] },
        { id: '2', name: 'Sweeper Hazard', parent: '1', position: { x: 2, y: 0.5, z: 0 }, scale: { x: 7.6, y: 0.7, z: 0.6 }, components: ['TriggerArea'], scripts: [] },
        { id: '3', position: { x: 1, y: 1, z: 1 }, components: [], scripts: [] },
        { id: '4', name: 'Sweeper Model', parent: '1', scale: { x: 2, y: 2, z: 2 }, components: ['GltfContainer'], scripts: [] }
      ],
      parcels: ['0,0', '1,0', '0,1', '1,1'],
      base: '0,0',
      spawnPoints: [{ name: 'Start', position: { x: 4, y: 8.2, z: 7 }, cameraTarget: { x: 14, y: 8.5, z: 7 } }]
    })
    expect(text.split('\n')).toEqual([
      'Scene limits: parcels 0,0 1,0 0,1 1,1, so x 0 to 32 m and z 0 to 32 m; y is up.',
      'Spawn point "Start" at 4 8.2 7, camera toward 14 8.5 7.',
      '- "Sweeper" (id 1) — at 25 9 7 m — turned 0 90 0 degrees',
      '    script src/scripts/Spinner.ts — degreesPerSecond: 55',
      '- "Sweeper Hazard" (id 2) — child of "Sweeper" — at 25 9.5 5 m — size 7.6 0.7 0.6 m — turned 0 90 0 degrees — has TriggerArea',
      '- "Sweeper Model" (id 4) — child of "Sweeper" — at 25 9 7 m — scale 2 2 2 — turned 0 90 0 degrees — has GltfContainer'
    ])
  })
})

describe('one review request', () => {
  const input = { files: [kitchen], guides: [], notes: [], missing: [] }
  const review = (write: Parameters<typeof runReview>[0]['write'], signal = new AbortController().signal, limited = false) =>
    runReview({ write, checklist: async () => checklist, input, signal, limited: () => limited })

  it('sends the request as the one user message and keeps what it can check of every block, the last one without END, a finding\'s second edit checked after its first', async () => {
    const sent: string[] = []
    const run = await review(async (turns) => {
      sent.push(...turns.map((turn) => `${turn.role}: ${turn.text}`))
      return { text: REPLY, usage }
    })
    expect(sent).toEqual([`user: ${reviewRequest(checklist, input)}`])
    expect(run).toMatchObject({ outcome: 'done', usage, checked: ['refusal_leaves_play_open', 'several_players', 'names_exist'], text: REPLY })
    expect(run.findings.map((finding) => [finding.id ?? finding.state, finding.severity])).toEqual([
      ['F1', 'breaks'], ['F2', 'misleads'], ['Q1', undefined], ['waiting', undefined], ['F3', 'polish']
    ])
    expect(run.findings[0].edits.map((edit) => edit.new.split('\n').length)).toEqual([3, 3])
    expect(run.findings[4].text).toContain('The served toast never names the dish.')
    expect(await reviewOf('CHECKED: names_exist')).toMatchObject({ outcome: 'done', checked: ['names_exist'], findings: [] })
  })

  it('never rejects: a failed, limited, stopped, late or unreadable review is its outcome', async () => {
    const fails = async (): Promise<never> => { throw new Error('overloaded') }
    expect(await review(fails)).toMatchObject({ outcome: 'failed', reason: 'overloaded', findings: [] })
    expect(await review(fails, new AbortController().signal, true)).toMatchObject({ outcome: 'limited' })
    const stop = new AbortController()
    stop.abort()
    expect(await review(async () => ({ text: REPLY, usage }), stop.signal)).toMatchObject({ outcome: 'stopped', findings: [] })
    const late = await review((_turns, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))), AbortSignal.timeout(5))
    expect(late.outcome).toBe('timeout')
    expect(await review(async () => ({ text: 'The code looks fine to me.', usage }))).toMatchObject({ outcome: 'unparsed', findings: [], text: 'The code looks fine to me.' })
    expect((await runReview({ write: async () => ({ text: REPLY, usage }), checklist: async () => { throw new Error('no checklist') }, input, signal: new AbortController().signal }))
      .outcome).toBe('failed')
    const broken = { findings: 0, questions: 0, get delivered(): Array<{ rule: string; old: string }> { throw new Error('broken record') } }
    expect(await runReview({ write: async () => ({ text: REPLY, usage }), checklist: async () => checklist, input, signal: new AbortController().signal, earlier: broken }))
      .toMatchObject({ outcome: 'unparsed', reason: 'broken record', usage, findings: [], text: REPLY })
  })
})
