import { afterEach, describe, expect, it, vi } from 'vitest'
import { createFileTools, FILE_TOOLS, sameBytes, type FileToolName, type ProjectFiles } from '../../../ui/src/ai/file-tools.ts'
import type { BrowserToolName } from '../../../contract/src/assistant.ts'
import { createCodeReview, type CodeReviewMode, type CodeReviewOptions } from './code-review-turn.ts'
import type { Checklist } from './code-review.ts'
import type { ModelWriter } from './model-builds.ts'
import type { BrowserCall, BrowserCallOptions } from './types.ts'

afterEach(() => { vi.useRealTimers() })

const rule = (id: string, title: string) => ({ id, title, ask: `${id} ask`, look: `${id} look`, needs: [], from: `${id} from` })
const CHECKLIST: Checklist = {
  version: 7,
  rules: [rule('refusal_leaves_play_open', 'a refused action leaves the game blocked'), rule('names_exist', 'the code looks up a name that does not exist')],
  leaveToMachines: []
}
const USAGE = { cost: 0.5, input: 9000, output: 700, cacheRead: 0, cacheWrite: 0 }

const KITCHEN = [
  "import { engine, Transform } from '@dcl/sdk/ecs'",
  "import { serveDish } from './scripts/runtime/game'",
  '',
  'let windowBusy = false',
  'const orders: string[] = []',
  '',
  'export function serve(dish: string): void {',
  '  if (windowBusy) return',
  '  const ordered = orders.indexOf(dish)',
  '  if (ordered < 0) {',
  "    toast('Nobody ordered that')",
  '    windowBusy = true',
  '    return',
  '  }',
  '  orders.splice(ordered, 1)',
  '  serveDish(dish)',
  '}',
  ...Array.from({ length: 30 }, (_, n) => `// station ${n + 1}: chop, cook and plate in this order, then carry the dish to the serving window`)
].join('\n')
const RUNTIME = "export function serveDish(dish: string): boolean {\n  return dish !== ''\n}\nexport const ROUND_SECONDS = 120\n"
const GUIDE = 'Work Station: hold E at the board to chop.'
const SCENE_JSON = JSON.stringify({ scene: { parcels: ['0,0', '1,0'], base: '0,0' }, spawnPoints: [{ name: 'spawn1', default: true, position: { x: [1, 3], y: 0, z: 2 } }] })
const BOARD_LAYOUT = JSON.stringify({ params: { mode: { type: 'enum', value: 'hold to work' }, seconds: { type: 'number', value: 2.5 } }, actions: [] })
// as inspect answers: each entity's own Transform in its parent's frame, the parent by number
const ENTITIES = [
  {
    id: '512', name: 'Board 1', components: {
      'core-schema::Name': { value: 'Board 1' },
      Transform: { position: { x: 13.4, y: 0, z: 14 }, rotation: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 },
      'asset-packs::Script': { value: [{ path: 'custom/work_station/scripts/work-station.ts', priority: 0, layout: BOARD_LAYOUT }] },
      GltfContainer: { src: 'assets/board.glb' }
    }
  },
  {
    id: '513', name: 'Counter', components: {
      Transform: { position: { x: 10, y: 1, z: 5 }, rotation: { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }, scale: { x: 1, y: 1, z: 1 }, parent: 0 },
      MeshRenderer: { mesh: { $case: 'box', box: { uvs: [] } } }
    }
  },
  { id: '514', name: 'Pass Area', components: { Transform: { position: { x: 1, y: 0, z: 0 }, scale: { x: 2, y: 1, z: 2 }, parent: 513 }, TriggerArea: {} } }
]
const CLEAN = JSON.stringify({ ok: true, run: { reloaded: true, errors: [], serverErrors: [] } })
const BROKEN = JSON.stringify({ ok: true, run: { reloaded: false, errors: ['src/game.ts(12,5): boom'], serverErrors: [] } })

const REPLY = [
  'CHECKED: refusal_leaves_play_open, names_exist',
  'FINDING',
  'rule: refusal_leaves_play_open',
  'severity: breaks',
  'where: src/game.ts:10-14',
  'player: A dish nobody ordered shuts the serving window for the rest of the round.',
  'basis: none',
  'EDIT src/game.ts',
  '<<<<<<< OLD',
  '    windowBusy = true',
  '    return',
  '=======',
  '    return',
  '>>>>>>> NEW',
  'END'
].join('\n')
const FOUND = REPLY.slice(REPLY.indexOf('FINDING'))

interface Called { tool: string; args: Record<string, unknown>; options?: BrowserCallOptions }

/** The editor: the page's own file tools over a project, inspect over a scene, and builds that answer `build`. */
function editor(project: Record<string, string> = {}, scene: { entities?: unknown[]; editMode?: boolean; hang?: (call: Called) => boolean; fail?: (call: Called) => string | undefined } = {}) {
  const encoder = new TextEncoder()
  const store = new Map<string, Uint8Array>(Object.entries({ 'scene.json': SCENE_JSON, 'src/scripts/runtime/game.ts': RUNTIME, 'custom/work_station/ai.md': GUIDE, ...project })
    .map(([path, content]) => [path, encoder.encode(content)]))
  const files: ProjectFiles = {
    paths: async () => [...store.keys()],
    read: async (path) => store.get(path),
    write: async (path, bytes, expected) => {
      if (!sameBytes(store.get(path), expected)) throw new Error('The file changed.')
      store.set(path, bytes)
    }
  }
  const fileTools = createFileTools(files)
  const calls: Called[] = []
  let build = CLEAN
  const call: BrowserCall = async (tool, args, signal, options) => {
    const called = { tool, args, ...options === undefined ? {} : { options } }
    calls.push(called)
    if (scene.hang?.(called) === true) return new Promise<string>(() => {})
    const failure = scene.fail?.(called)
    if (failure !== undefined) throw new Error(failure)
    if ((FILE_TOOLS as readonly string[]).includes(tool)) return fileTools(tool as FileToolName, args, signal ?? new AbortController().signal)
    const request = args.request
    if (tool === 'scene_request' && typeof request === 'object' && request !== null && 'type' in request && request.type === 'inspect') {
      const entities = scene.entities ?? ENTITIES
      const offset = 'offset' in request && typeof request.offset === 'number' ? request.offset : 0
      return JSON.stringify({ selected: [], editMode: scene.editMode ?? true, total: entities.length, offset, entities: entities.slice(offset, offset + 150) })
    }
    return tool === 'build' ? build : '{}'
  }
  return { call, calls, builds: (answer: string) => { build = answer }, text: (path: string) => new TextDecoder().decode(store.get(path)) }
}

/** A model request that answers `reply` once it is released, and fails as a real one does when its signal aborts. */
function model(reply = REPLY) {
  let release = () => {}
  const released = new Promise<void>((resolve) => { release = resolve })
  const write = vi.fn<ModelWriter>((_turns, signal) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('The request was aborted.')), { once: true })
    void released.then(() => resolve({ text: reply, usage: USAGE }))
  }))
  return { write, release }
}

function reviewed(mode: CodeReviewMode, page = editor(), overrides: Partial<CodeReviewOptions> = {}) {
  const { write, release } = model()
  const info = vi.fn()
  const slot = vi.fn(async (_signal: AbortSignal) => ({ release: vi.fn(), writers: 2 }))
  let blocked = false
  // the assistant's calls reach the review after they end, as pi.ts's observedCall hands them over
  const assistant = async (tool: BrowserToolName, args: Record<string, unknown>): Promise<string> => {
    let text = ''
    let failure: string | undefined
    try {
      text = await page.call(tool, args)
      return text
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error)
      throw error
    } finally {
      review.saw(tool, args, text, failure)
    }
  }
  const review = createCodeReview({
    mode, checklist: async () => CHECKLIST, write, call: page.call, slot,
    blocked: () => blocked, logger: { info }, ...overrides
  })
  const reviewerCalls = () => page.calls.filter((called) => called.options?.by === 'reviewer')
  const ended = () => vi.waitFor(() => expect(info).toHaveBeenCalledWith(expect.stringMatching(/^assistant code review outcome=/)))
  return { review, page, write, release, slot, assistant, reviewerCalls, ended, block: () => { blocked = true } }
}

const firstUserText = (write: ReturnType<typeof vi.fn<ModelWriter>>): string => write.mock.calls[0]?.[0][0]?.text ?? ''

describe('the code review beside a turn', () => {
  it('reads the scene, the prefab guides and the runtime exports the copy lacks as the reviewer, never a game file, and keeps what its one request found from the assistant in shadow', async () => {
    const { review, page, write, release, slot, assistant, reviewerCalls } = reviewed('shadow')
    review.begin()
    await assistant('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null })
    await assistant('build', {})
    await vi.waitFor(() => expect(write).toHaveBeenCalledOnce())

    expect(reviewerCalls().map(({ tool, args }) => [tool, args])).toEqual([
      ['scene_request', { request: { type: 'inspect', offset: 0 }, label: 'Reviewing the code' }],
      ['read_file', { path: 'scene.json', label: 'Reviewing the code' }],
      ['read_file', { path: 'custom/work_station/ai.md', label: 'Reviewing the code' }],
      ['search_files', { query: '^export (function|const|class|interface|type) ', regex: true, match: 'src/scripts/runtime/game.', label: 'Reviewing the code' }]
    ])
    expect(reviewerCalls().every((called) => called.options?.writerOnly === true)).toBe(true)
    expect(page.calls.filter((called) => called.tool === 'read_file' && String(called.args.path).startsWith('src/'))).toEqual([])
    expect(slot).toHaveBeenCalledOnce()

    const request = firstUserText(write)
    expect(request).toContain('Scene limits: parcels 0,0 1,0, so x 0 to 32 m and z 0 to 16 m; y is up.\nSpawn point "spawn1" at 2 0 2.')
    expect(request).toContain('- "Board 1" (id 512) — at 13.4 0 14 m — has GltfContainer\n' +
      '    script custom/work_station/scripts/work-station.ts — mode: "hold to work", seconds: 2.5')
    expect(request).toContain('- "Counter" (id 513) — at 10 1 5 m — size 1 1 1 m — turned 0 90 0 degrees — has MeshRenderer')
    // one metre along the turned counter's x is one metre toward -z
    expect(request).toContain('- "Pass Area" (id 514) — child of "Counter" — at 10 1 4 m — size 2 1 2 m — turned 0 90 0 degrees — has TriggerArea')
    expect(request).toContain(`<guide path="custom/work_station/ai.md">\n${GUIDE}\n</guide>`)
    expect(request).toContain('src/scripts/runtime/game.ts:1: export function serveDish(dish: string): boolean {')
    expect(request).toContain('src/scripts/runtime/game.ts:4: export const ROUND_SECONDS = 120')
    expect(request).toContain('<not_given>\nNothing.\n</not_given>')

    release()
    await vi.waitFor(() => expect(review.takeUsage()).toEqual({ ...USAGE, calls: 1 }))
    review.end()
    expect(review.takeRecord()).toEqual({
      mode: 'shadow', outcome: 'done', checklist: 7, startedMs: expect.any(Number), ms: expect.any(Number), slotWaitMs: expect.any(Number), writersAtStart: 2,
      inputs: { files: 1, lines: KITCHEN.split('\n').length, chars: KITCHEN.length, scene: true, guides: 1, notes: 1, missing: [] },
      usage: USAGE, checked: ['refusal_leaves_play_open', 'names_exist'],
      findings: [{ id: 'F1', rule: 'refusal_leaves_play_open', severity: 'breaks', path: 'src/game.ts', lines: '10-14', basis: 'none', state: 'shadow', text: FOUND }],
      linesAfterReview: 0
    })
    expect(review.takeRecord()).toBeUndefined()
  })

  it('starts at the first clean build that follows 2,000 characters of game source written this turn, and records why it did not run', async () => {
    const { review, page, write, release, assistant, reviewerCalls, block } = reviewed('shadow')
    release()
    const notRun = (reason: string) => ({ mode: 'shadow', outcome: 'not_run', reason, checked: [], findings: [] })

    review.begin()
    await assistant('write_file', { path: 'src/hud.ts', content: `// ${'h'.repeat(997)}`, revision: null })
    await assistant('build', {})
    review.end()
    expect(review.takeRecord()).toEqual(notRun('below_floor'))

    review.begin()
    await assistant('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null })
    review.end()
    expect(review.takeRecord()).toEqual(notRun('no_clean_build'))

    review.begin()
    await assistant('edit_file', { path: 'src/game.ts', old: 'let windowBusy = false', new: `let windowBusy = false // ${'w'.repeat(2_000)}` })
    page.builds(BROKEN)
    await assistant('build', {})
    expect(reviewerCalls()).toEqual([])
    page.builds(CLEAN)
    await assistant('build', {})
    await vi.waitFor(() => expect(write).toHaveBeenCalledOnce())
    review.end()
    expect(review.takeRecord()).toMatchObject({ outcome: 'done', findings: [{ state: 'shadow' }] })

    review.begin()
    await assistant('edit_file', { path: 'src/game.ts', old: 'const orders', new: `// ${'o'.repeat(2_000)}\nconst orders` })
    block()
    await assistant('build', {})
    review.end()
    expect(review.takeRecord()).toEqual(notRun('blocked'))
    expect(write).toHaveBeenCalledOnce()

    const off = reviewed('off')
    off.review.begin()
    await off.assistant('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null })
    await off.assistant('build', {})
    off.review.end()
    expect(off.review.takeRecord()).toEqual({ mode: 'off', outcome: 'not_run', reason: 'off', checked: [], findings: [] })
    expect(off.reviewerCalls()).toEqual([])
  })

  it('does not review a copy that cannot stand for the game: a file it imports that the copy does not hold, or one written this turn it could not follow', async () => {
    const rules = 'export const RULES = { maxOrders: 3 }\n'
    const { review, write, release, assistant, reviewerCalls } = reviewed('shadow', editor({ 'src/rules.ts': rules, 'src/other.ts': 'export const other = 1\n' }))
    release()
    const imports = `import { RULES } from './rules'\nimport data from './levels.json'\n${KITCHEN}`
    review.begin()
    await assistant('write_file', { path: 'src/game.ts', content: imports, revision: null })
    await assistant('build', {})
    expect(reviewerCalls()).toEqual([])
    await assistant('read_file', { path: 'src/rules.ts' })
    await assistant('build', {})
    await vi.waitFor(() => expect(write).toHaveBeenCalledOnce())
    expect(firstUserText(write)).toContain('<file path="src/rules.ts" lines="2">\n1| export const RULES = { maxOrders: 3 }')
    review.end()
    expect(review.takeRecord()).toMatchObject({ outcome: 'done', inputs: { files: 2 } })

    review.begin()
    // the copy never held it: what the edit made of it is unknown
    await assistant('edit_file', { path: 'src/other.ts', old: 'other = 1', new: `other = 2 // ${'x'.repeat(2_000)}` })
    await assistant('build', {})
    review.end()
    expect(review.takeRecord()).toMatchObject({ outcome: 'not_run', reason: 'no_whole_copy' })
    expect(write).toHaveBeenCalledOnce()
  })

  it('cuts off a review the turn ends without: late while it asks the model, no_slot before it has a writer\'s place, stopped when the conversation stops', async () => {
    const asking = reviewed('shadow')
    asking.review.begin()
    await asking.assistant('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null })
    await asking.assistant('build', {})
    await vi.waitFor(() => expect(asking.write).toHaveBeenCalledOnce())
    asking.review.end()
    expect(asking.write.mock.calls[0][1].aborted).toBe(true)
    expect(asking.review.takeRecord()).toMatchObject({ outcome: 'late', writersAtStart: 2, findings: [] })
    expect(asking.review.takeUsage().calls).toBe(0)

    let placeAsked: AbortSignal | undefined
    const waiting = reviewed('shadow', editor(), {
      slot: (signal) => new Promise((_resolve, reject) => {
        placeAsked = signal
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    })
    waiting.review.begin()
    await waiting.assistant('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null })
    await waiting.assistant('build', {})
    await vi.waitFor(() => expect(placeAsked).toBeDefined())
    waiting.review.end()
    expect(placeAsked?.aborted).toBe(true)
    expect(waiting.write).not.toHaveBeenCalled()
    expect(waiting.review.takeRecord()).toMatchObject({ outcome: 'no_slot', inputs: { scene: true } })

    const stopped = reviewed('shadow')
    stopped.review.begin()
    await stopped.assistant('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null })
    await stopped.assistant('build', {})
    await vi.waitFor(() => expect(stopped.write).toHaveBeenCalledOnce())
    stopped.review.stop()
    expect(stopped.write.mock.calls[0][1].aborted).toBe(true)
    stopped.review.end()
    expect(stopped.review.takeRecord()).toMatchObject({ outcome: 'stopped' })
  })

  it('answers a request past its deadline as timeout, and a failed one as failed, or limited when every account is then at its limit', async () => {
    const ended = (info: ReturnType<typeof vi.fn>) => vi.waitFor(() => expect(info).toHaveBeenCalledWith(expect.stringMatching(/^assistant code review outcome=/)))
    const slowLog = vi.fn()
    const slow = reviewed('shadow', editor(), { deadlineMs: 20, logger: { info: slowLog } })
    slow.review.begin()
    await slow.assistant('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null })
    await slow.assistant('build', {})
    await ended(slowLog)
    expect(slow.review.takeRecord()).toMatchObject({ outcome: 'timeout', reason: 'The review took over 0.02 s.' })

    for (const limited of [false, true]) {
      const info = vi.fn()
      const failing = reviewed('shadow', editor(), {
        logger: { info },
        write: async () => {
          if (limited) failing.block()
          throw new Error('overloaded')
        }
      })
      failing.review.begin()
      await failing.assistant('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null })
      await failing.assistant('build', {})
      await ended(info)
      expect(failing.review.takeRecord()).toMatchObject({ outcome: limited ? 'limited' : 'failed', reason: 'overloaded', findings: [] })
    }
  })

  it('goes on without what a read could not give, and says what that was: a failed read, a playing scene, a read the page never answers', async () => {
    const failed = reviewed('shadow', editor({}, { fail: (called) => called.tool === 'scene_request' ? 'The editor did not answer the review\'s read in time.' : undefined }))
    failed.release()
    failed.review.begin()
    await failed.assistant('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null })
    await failed.assistant('build', {})
    await vi.waitFor(() => expect(failed.write).toHaveBeenCalledOnce())
    expect(failed.reviewerCalls().map((called) => called.tool)).toEqual(['scene_request', 'search_files'])
    expect(firstUserText(failed.write)).toContain('<scene>\nNot given.\n</scene>')
    expect(firstUserText(failed.write)).toContain('<not_given>\n- the scene: The editor did not answer the review\'s read in time.\n</not_given>')

    const playing = reviewed('shadow', editor({}, { editMode: false }))
    playing.release()
    playing.review.begin()
    await playing.assistant('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null })
    await playing.assistant('build', {})
    await vi.waitFor(() => expect(playing.write).toHaveBeenCalledOnce())
    expect(firstUserText(playing.write)).toContain('<scene>\nNot given.\n</scene>')
    expect(firstUserText(playing.write)).toContain('- the scene: it was playing, so the editor held the running game, not the scene as built')

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const stuck = reviewed('shadow', editor({}, { hang: (called) => called.tool === 'read_file' && called.args.path === 'scene.json' }))
    stuck.release()
    stuck.review.begin()
    await stuck.assistant('write_file', { path: 'src/game.ts', content: KITCHEN, revision: null })
    await stuck.assistant('build', {})
    await vi.advanceTimersByTimeAsync(29_999)
    expect(stuck.write).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(stuck.write).toHaveBeenCalledOnce()
    const request = firstUserText(stuck.write)
    expect(request).toContain('- "Pass Area" (id 514) — child of "Counter" — at 10 1 4 m')
    expect(request).toContain('<not_given>\n- scene.json, for the parcels and spawn points: the review\'s reads took over 30 s\n' +
      '- custom/work_station/ai.md: the review\'s reads took over 30 s\n' +
      '- src/scripts/runtime/game: its exports were not read (the review\'s reads took over 30 s)\n</not_given>')
  })
})
