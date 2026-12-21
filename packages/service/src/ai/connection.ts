import { createToolQueue } from '../../../contract/src/assistant-queue.ts'
import type { ILoggerComponent } from '@well-known-components/interfaces'
import { ASSISTANT_ID, ASSISTANT_MAX_IMAGE_BYTES, isCatalogSearch, object } from '../../../contract/src/assistant.ts'
import type { AssistantServerMessage, BrowserToolName, ValidationSample } from '../../../contract/src/assistant.ts'
import type { AiSendParams } from '../../../contract/src/shell.ts'
import { editorToolContent, editorToolDeadlineMs, editorToolTimeoutMessage } from '../../../contract/src/editor-tools.ts'
import type { EditorToolContent } from '../../../contract/src/editor-tools.ts'
import { MEMORY_ID, MEMORY_KEY } from './memory.ts'
import type { MemoryRef, MemorySaveResult, WalletMemory } from './memory.ts'
import type { WalletUsage } from './usage.ts'
import type { AssistantTurnOutcome } from '../../../contract/src/analytics.ts'
import type { SessionOperations } from './operations.ts'
import type { StepRecord, WalletSessionLog } from './session-log.ts'
import { ProviderLimited, ProviderRateLimited, ToolRefused } from './types.ts'
import { timingLine } from './turn-timing.ts'
import type { AgentFactory, AssistantAgent, BrowserCallOptions, CompactionStep, TurnLimit } from './types.ts'
import type { WalletImages } from './thumbnail.ts'
import { measurementRow, sceneOperations } from './measurements.ts'

export function sceneTiming(request: unknown): string {
  if (!object(request)) return 'other'
  if (request.type === 'batch' && Array.isArray(request.requests)) return 'batch size=' + request.requests.length
  return typeof request.type === 'string' && sceneOperations.has(request.type) ? request.type : 'other'
}

function scriptFailure(text: string): string {
  if (text.includes('Model build timed out')) return 'timeout'
  if (!text.includes('The model script failed:')) return 'other'
  if (/Unexpected token|Unexpected identifier|already been declared|missing \)|Unexpected end of input/.test(text)) return 'syntax'
  if (/is not defined|before initialization/.test(text)) return 'reference'
  if (/is not a function|is not a constructor/.test(text)) return 'call'
  if (/Unknown finish|unknown shared material/i.test(text)) return 'material'
  if (/must be between|must be an integer|positive dimensions|must have length/.test(text)) return 'dimensions'
  if (/animation target|values per key|Duplicate axis/.test(text)) return 'animation'
  return 'script'
}

export function modelTiming(request: unknown, ok: boolean, text: string): string {
  if (!object(request) || request.type !== 'buildModel') return ''
  if (!ok) {
    const reason = text.includes('too steep to walk') ? 'grade'
      : text.includes('trees must be') || text.includes('canopy must be') ? 'tree_count'
      : text.includes('exceeds the authoring limits') ? 'size'
      : text.includes('outside the terrain') || text.includes('outside the land') ? 'bounds'
      : text.includes('unknown area') || text.includes('leaves the terrain') ? 'path'
      : scriptFailure(text)
    return ' model_failure=' + reason
  }
  let value: unknown
  try { value = JSON.parse(text) } catch { return '' }
  if (!object(value) || !object(value.delivery)) return ''
  const { delivery } = value
  const phases = ['saveMs', 'mapMs', 'placementMs'].map(key => {
    const ms = delivery[key]
    return typeof ms === 'number' && Number.isSafeInteger(ms) && ms >= 0 ? ' ' + key + '=' + ms : ''
  }).join('')
  return phases + (typeof delivery.mapped === 'boolean' ? ' mapped=' + delivery.mapped : '')
}

export function mobileTiming(text: string): string {
  let result: unknown
  try { result = JSON.parse(text) } catch { return '' }
  if (!object(result) || !object(result.timingMs)) return ''
  const phases = result.timingMs
  return ['start', 'ready', 'hud', 'modals'].map(key => {
    const ms = phases[key]
    return typeof ms === 'number' && Number.isSafeInteger(ms) && ms >= 0 ? ` ${key}_ms=${ms}` : ''
  }).join('')
}

export const MAX_TURN_RESULT_CHARS = 2_000_000
// what a picture counts against that limit: it costs the model far less than its encoded size in text
export const TURN_PICTURE_CHARS = 3_000
// above the largest picture the editor sends; what a picture has beyond it counts in full, so the limit still bounds the data held
export const TURN_PICTURE_PLAIN_CHARS = 200_000
const TURN_LIMIT_MS = 60 * 60_000
// how long before its time limit a turn stops taking tool calls, so the assistant still has time to write its reply
const TURN_CLOSING_MS = 5 * 60_000
// messages asking for tools a closing turn's assistant may still send once told to stop, each refused, before the turn is paused instead
const CLOSING_REFUSALS = 3
// how long a turn may go on once its assistant, having said it was done, was sent back for the validation its changes lack
const REVIEW_TAIL_MS = 15 * 60_000
const REVIEW_TAIL = `${REVIEW_TAIL_MS / 60_000} minutes`
const CLOSING_REASON: Record<TurnLimit, string> = {
  reading: 'this turn has read as much as one turn can hold', time: 'this turn is at its time limit',
  review: `the ${REVIEW_TAIL} this turn had to finish checking the game are over`
}
// ran: the call that reached the reading limit did its work in the editor, only its result is withheld
const closingNote = (limit: TurnLimit, ran: boolean): string =>
  `${ran ? 'This call ran, but its result is withheld' : 'This call did not run'}: ${CLOSING_REASON[limit]}. ` +
  'Call no more tools: none will run. Write your closing reply to the creator now: what is built, what you checked, and what is untested or unfinished.'
const MAX_LABEL_CHARS = 80
// the model sees the stopped turn's finished calls; this says why the rest never ran
const STOPPED_NOTE = '[The creator stopped your previous reply before it finished. What it already changed in the project stays.]'
const NOT_KEPT_NOTE: Partial<Record<MemorySaveResult, string>> = {
  too_large: 'This conversation is now too long to keep: the assistant remembers it while this page stays open, ' +
    'but not after a reload. Start a new chat to carry on with a fresh memory.',
  full: 'The assistant could not keep this conversation for later: its storage is full. ' +
    'It remembers it while this page stays open, but not after a reload.'
}
const TOOL_LABELS: Record<BrowserToolName, string> = {
  playtest: 'Testing the game', ui_layout: 'Measuring the UI', mobile_check: 'Checking the phone layout in the editor',
  build: 'Building the scene', scene_request: 'Editing the scene', write_file: 'Saving a file', asset_request: 'Working with assets',
  read_file: 'Reading a file', list_files: 'Listing files', view: 'Looking at the scene',
  search_files: 'Searching the code', edit_file: 'Editing a file'
}

// past the editor's own deadline for a call: the editor answers first, this covers one that never does
const DEADLINE_GRACE_MS = 30_000
// the code review's reads are quick or stuck, and the assistant's own calls queue behind one (their waitMs): counted
// from when the browser gets it
const REVIEWER_CALL_MS = 5_000

// a picture is quick or stuck: the browser gives up on it sooner, this covers an editor that does not
export function toolTimeout(tool: BrowserToolName, args: Record<string, unknown> = {}): number {
  if (tool === 'read_file' || tool === 'list_files' || tool === 'search_files') return 60_000
  if (tool === 'view') return 2 * 60_000
  const deadline = editorToolDeadlineMs(tool, args)
  return deadline === undefined ? 15 * 60_000 : deadline + DEADLINE_GRACE_MS
}

function renderSample(raw: unknown): ValidationSample['render'] {
  if (!object(raw)) return
  const { focus, frames, elapsedMs, maxGapMs } = raw
  const count = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 3_600_000
  if ((focus === 'focused' || focus === 'unfocused' || focus === 'mixed') &&
    count(frames) && count(elapsedMs) && count(maxGapMs) && maxGapMs <= elapsedMs) return { focus, frames, elapsedMs, maxGapMs }
}

function childSample(raw: unknown): ValidationSample['children'] {
  if (!object(raw)) return
  const { requested, groups, grouped, applied, retry } = raw
  const count = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 200
  if (count(requested) && requested > 0 && count(groups) && count(grouped) && count(applied) && count(retry) &&
    (groups > 0) === (grouped > 0) && groups * 2 <= grouped && grouped <= requested && applied + retry <= grouped)
    return { requested, groups, grouped, applied, retry }
}

function validationSample(tool: BrowserToolName, raw: unknown): ValidationSample | undefined {
  if (!object(raw)) return
  const { visibility, clock } = raw
  if (visibility !== 'hidden' && visibility !== 'visible' && visibility !== 'mixed') return
  const render = renderSample(raw.render)
  if (tool === 'scene_request') {
    const children = childSample(raw.children)
    return clock === 'none' && render ? { visibility, clock, render, ...(children ? { children } : {}) } : undefined
  }
  if (tool !== 'build' && tool !== 'mobile_check' && tool !== 'playtest') return
  if (clock === 'control' || clock === 'page' || clock === 'worker' || clock === 'fallback')
    return { visibility, clock, ...(render ? { render } : {}) }
}

interface Pending {
  turnId: string
  tool: BrowserToolName
  writerOnly: boolean
  by?: BrowserCallOptions['by']
  /** counted: what a result the browser sent took of the turn's reading limit. */
  finish(ok: boolean, text: string, counted?: number, validation?: ValidationSample): void
}

/** What a result's content counts against a turn's reading limit: its text in full, each picture a fixed amount plus its excess. */
export function countedChars(content: EditorToolContent[]): number {
  return content.reduce((sum, part) => sum + (part.type === 'image'
    ? TURN_PICTURE_CHARS + Math.max(0, part.data.length - TURN_PICTURE_PLAIN_CHARS) : part.text.length), 0)
}

function resultChars(tool: BrowserToolName, ok: boolean, text: string, writerOnly: boolean): number {
  if (!ok) return text.length
  try {
    const content = editorToolContent(tool, text)
    // of a model writer's result the assistant gets the preview, and a short summary the writer's side caps
    return countedChars(writerOnly ? content.filter((part) => part.type === 'image') : content)
  } catch {
    // not an answer the tool gives: no picture can be told from its text
    return text.length
  }
}

/** Why a turn was stopped before it finished on its own. */
type StopCause = Exclude<AssistantTurnOutcome, 'completed'>

const PAUSED: Record<TurnLimit, { message: string; cause: StopCause }> = {
  reading: { message: 'The turn read as much as one turn can hold.', cause: 'failed' },
  time: { message: 'The turn reached its 60-minute limit.', cause: 'timed_out' },
  review: { message: `The turn used the ${REVIEW_TAIL} it had to finish checking the game.`, cause: 'timed_out' }
}

interface ActiveTurn {
  id: string
  controller: AbortController
  /** Aborted when the turn reaches `limit`: it takes no more tool calls and ends with the reply the assistant writes. */
  closing: AbortController
  limit?: TurnLimit
  /** The assistant's latest message that asked for a tool, as its agent numbers them. */
  message: number
  /** The first message to have a tool answered with the closing instruction: the assistant wrote it before it knew. */
  told?: number
  /** The messages after `told` that asked for tools. */
  refused: Set<number>
  /** The assistant wrote to the creator after the last tool it asked for. */
  replied: boolean
  chars: number
  resumable: boolean
  steps: number
  lastStepAt: number
  startedAt: number
  firstTextMs?: number
  cause?: StopCause
  /** The creator reset or forgot the conversation while this turn ran: neither the agent nor its memory is kept. */
  discarded: boolean
  tools: { toolCalls: number; failedToolCalls: number; builds: number; failedBuilds: number }
  stepLog: StepRecord[]
}

const MAX_STEPS_LOGGED = 2000

export function parsePrompt(value: unknown): AiSendParams | null {
  if (!object(value) || !['claude', 'codex'].includes(String(value.provider))) return null
  if (typeof value.text !== 'string' || !value.text.trim()) return null
  if (value.context !== undefined && typeof value.context !== 'string') return null
  if (value.model !== undefined && (typeof value.model !== 'string' || value.model.length > 120)) return null
  if (value.images !== undefined && (!Array.isArray(value.images) || value.images.length > 4 || value.images.some((image) =>
    !object(image) || typeof image.name !== 'string' || image.name.length > 200 ||
    typeof image.dataUrl !== 'string' || image.dataUrl.length > Math.ceil(ASSISTANT_MAX_IMAGE_BYTES / 3) * 4 + 64 ||
    !/^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(image.dataUrl)
  ))) return null
  return value as unknown as AiSendParams
}

// A build that did not compile is a tool call that worked: the browser answers it ok, with ok:false in its text.
function compileFailed(text: string): boolean {
  try {
    const result: unknown = JSON.parse(text)
    return object(result) && result.ok === false
  } catch {
    return false
  }
}

// null: none sent; undefined: one that isn't valid
function parseMemory(value: unknown): MemoryRef | null | undefined {
  if (value === undefined) return null
  if (!object(value) || typeof value.id !== 'string' || !MEMORY_ID.test(value.id) ||
    typeof value.key !== 'string' || !MEMORY_KEY.test(value.key)) return undefined
  return { id: value.id, key: value.key }
}

export function createConnection(options: {
  factory: AgentFactory
  logger: Pick<ILoggerComponent.ILogger, 'error' | 'info'>
  send(message: AssistantServerMessage): void
  /** true, or why the turn is refused */
  allowTurn(): true | string
  usage?: WalletUsage
  memory?: WalletMemory
  images?: WalletImages
  toolTimeoutMs?: number
  turnTimeoutMs?: number
  operations?: SessionOperations
  sessions?: WalletSessionLog
}) {
  let agent: AssistantAgent | null = null
  // the project and the browser's memory the agent belongs to, then also the provider and model it runs on
  let place = ''
  let identity = ''
  // the memory id when the browser keeps one, so a session log matches the creator's chat
  let conversation = ''
  let active: ActiveTurn | null = null
  let closed = false
  let running: Promise<void> | undefined
  let stopping: Promise<void> | undefined
  let saving: Promise<void> = Promise.resolve()
  const browserCalls = createToolQueue()
  // the kept agent's last turn was stopped by the creator
  let stoppedBefore = false
  const pending = new Map<string, Pending>()
  const send = (message: AssistantServerMessage) => { if (!closed) options.send(message) }

  function abort(message?: string, resumable = false, cause: StopCause = 'cancelled'): void {
    if (active !== null && !active.controller.signal.aborted) {
      active.cause ??= cause
      if (message !== undefined) {
        active.resumable = resumable
        send({ kind: 'event', event: { kind: 'error', turnId: active.id, message, ...(resumable ? { resumable } : {}) } })
      }
    }
    active?.controller.abort()
    for (const request of pending.values()) request.finish(false, 'The turn was cancelled.')
    stopping = agent?.abort().catch(() => send({ kind: 'failure', message: 'Unable to stop the assistant.' }))
  }

  // paused and resumable: how a limit ends a turn that does not close with a reply
  function pause(turn: ActiveTurn, limit: TurnLimit): void {
    if (active !== turn) return
    abort(PAUSED[limit].message, true, PAUSED[limit].cause)
  }

  function close(turn: ActiveTurn, limit: TurnLimit): void {
    if (turn.limit !== undefined || turn.controller.signal.aborted) return
    turn.limit = limit
    options.logger.info(`assistant closing turn=${turn.id} limit=${limit} ms=${Date.now() - turn.startedAt} steps=${turn.steps}`)
    turn.closing.abort()
  }

  // message: which of the assistant's messages asks for the tool; none for a model writer's call, which tells the assistant nothing.
  // Refusals count by message, from the one after the assistant was told, so a model that goes on asking cannot loop.
  function admit(turn: ActiveTurn, tool: string, message?: number): void {
    if (turn.limit === undefined) return
    if (message !== undefined) {
      turn.told ??= message
      if (message > turn.told) turn.refused.add(message)
    }
    options.logger.info(`assistant refused turn=${turn.id} tool=${tool} limit=${turn.limit} refused=${turn.refused.size}`)
    if (turn.refused.size > CLOSING_REFUSALS) pause(turn, turn.limit)
    throw new ToolRefused(closingNote(turn.limit, false))
  }

  function call(tool: BrowserToolName, { label: said, ...args }: Record<string, unknown>, signal?: AbortSignal, { writerOnly = false, by }: BrowserCallOptions = {}): Promise<string> {
    const turn = active
    const message = writerOnly ? undefined : turn?.message
    if (turn !== null && !writerOnly) turn.replied = false
    const label = typeof said === 'string' && said.trim() !== '' ? said.trim().slice(0, MAX_LABEL_CHARS) : undefined
    const reviewer = by === 'reviewer'
    const queued = Date.now()
    // The browser serializes edits; queued calls must not spend their timeout waiting for earlier ones.
    return browserCalls.run(isCatalogSearch(tool, args), () => {
      if (turn === null || active !== turn || turn.controller.signal.aborted || signal?.aborted) throw new Error('Turn cancelled')
      admit(turn, tool, message)
      const live = turn
      const controller = turn.controller
      const callId = crypto.randomUUID()
      // the model's thinking is the gap since the last step ended, the tool's work is the rest, and the time it waited
      // behind other calls neither: the review's reads are no steps of the assistant's, so they leave both alone
      const asked = Date.now()
      const waitMs = asked - queued
      const busy = [...pending.values()].some((request) => request.by !== 'reviewer')
      const thinking = reviewer || busy ? 0 : Math.max(0, queued - live.lastStepAt)
      const step = ++live.steps
      return new Promise<string>((resolve, reject) => {
        const cancel = () => finish(false, 'The turn was cancelled.')
        const limit = reviewer ? REVIEWER_CALL_MS : options.toolTimeoutMs ?? toolTimeout(tool, args)
        const timer = setTimeout(() => {
          if (reviewer) {
            finish(false, 'The editor did not answer the review\'s read in time.')
            return
          }
          tally(live, tool, false)
          // the socket answers pings (server.ts closes it otherwise): the page is there, its editor never answered
          options.logger.info(`assistant tool timeout turn=${live.id} n=${step} tool=${tool} limit=${limit}ms`)
          if (editorToolDeadlineMs(tool, args) !== undefined) {
            // the editor gives up on these itself; one that does not has not got that yet, or is stuck. The model can
            // retry once or carry on, so the turn goes on.
            finish(false, editorToolTimeoutMessage(tool, limit, 'the editor may have reloaded, or it is stuck on the scene'))
            return
          }
          finish(false, 'The browser did not answer the tool request.')
          // paused, not ended: the conversation keeps the failed call, so Continue picks up from it
          abort(`${label ?? TOOL_LABELS[tool]} timed out. Check the scene, then continue.`, true, 'timed_out')
        }, limit)
        function finish(ok: boolean, text: string, counted?: number, validation?: ValidationSample) {
          if (!pending.delete(callId)) return
          clearTimeout(timer)
          const toolMs = Date.now() - asked
          options.logger.info(`assistant step turn=${live.id} n=${step} tool=${tool}${by === undefined ? '' : ` by=${by}`} think=${thinking}ms ` +
            `tool_ms=${toolMs} ok=${ok} chars=${text.length}` + (counted === undefined ? '' : ` counted=${counted}`) +
            (tool === 'scene_request' ? ` operation=${sceneTiming(args.request)} queue_ms=${waitMs}` + modelTiming(args.request, ok, text) : '') +
            (tool === 'mobile_check' ? mobileTiming(text) : ''))
          if (live.stepLog.length < MAX_STEPS_LOGGED) {
            live.stepLog.push({
              n: step, tool, thinkMs: thinking, toolMs, ok, chars: text.length, ...counted === undefined ? {} : { counted },
              ...validation ? { validation } : {},
              ...by === undefined ? {} : { by }, ...waitMs > 0 ? { waitMs } : {}
            })
          }
          if (!reviewer) live.lastStepAt = Date.now()
          signal?.removeEventListener('abort', cancel)
          controller.signal.removeEventListener('abort', cancel)
          if (ok) resolve(text)
          else reject(new Error(text))
        }
        pending.set(callId, { turnId: turn.id, tool, writerOnly, by, finish })
        signal?.addEventListener('abort', cancel, { once: true })
        turn.controller.signal.addEventListener('abort', cancel, { once: true })
        send({ kind: 'call', turnId: turn.id, callId, tool, args, ...(label === undefined ? {} : { label }) })
      })
    })
  }

  // the summary runs between steps: its time is neither the model's thinking nor the next tool's
  function compacted(step: CompactionStep): void {
    const live = active
    if (live === null) return
    const n = ++live.steps
    const thinkMs = Math.max(0, Date.now() - step.ms - live.lastStepAt)
    options.logger.info(`assistant step turn=${live.id} n=${n} tool=compaction think=${thinkMs}ms tool_ms=${step.ms} ok=${step.ok} ` +
      `tokens_before=${step.tokensBefore ?? 0} tokens_after=${step.tokensAfter ?? 0}`)
    if (live.stepLog.length < MAX_STEPS_LOGGED) {
      live.stepLog.push({
        n, tool: 'compaction', thinkMs, toolMs: step.ms, ok: step.ok, chars: step.summaryChars,
        ...step.tokensBefore === undefined ? {} : { tokensBefore: step.tokensBefore },
        ...step.tokensAfter === undefined ? {} : { tokensAfter: step.tokensAfter }
      })
    }
    live.lastStepAt = Date.now()
  }

  function tally(turn: ActiveTurn, tool: BrowserToolName, ok: boolean, text = ''): void {
    turn.tools.toolCalls++
    if (!ok) turn.tools.failedToolCalls++
    if (tool === 'build') {
      turn.tools.builds++
      if (!ok || compileFailed(text)) turn.tools.failedBuilds++
    }
  }

  async function prompt(turnId: string, projectId: string, params: AiSendParams, ref: MemoryRef | null): Promise<void> {
    const startedAt = Date.now()
    const turn: ActiveTurn = {
      id: turnId, controller: new AbortController(), closing: new AbortController(), message: 0, refused: new Set(), replied: false,
      chars: 0, resumable: false, discarded: false, steps: 0, lastStepAt: startedAt, startedAt,
      tools: { toolCalls: 0, failedToolCalls: 0, builds: 0, failedBuilds: 0 }, stepLog: []
    }
    active = turn
    let started = false
    let turnAgent: AssistantAgent | null = null
    let ok = false
    let tracked: string | undefined
    const limit = options.turnTimeoutMs ?? TURN_LIMIT_MS
    // a limit shorter than twice that time closes halfway
    const closer = setTimeout(() => close(turn, 'time'), limit - Math.min(TURN_CLOSING_MS, limit / 2))
    const timer = setTimeout(() => pause(turn, 'time'), limit)
    let reviewTail: ReturnType<typeof setTimeout> | undefined
    try {
      if (options.usage !== undefined && await options.usage.exhausted()) {
        options.operations?.rejected('allowance')
        const balance = await options.usage.balance()
        const resetAt = balance.weeklyPercent >= 100 ? balance.weeklyResetAt : balance.dailyResetAt
        send({ kind: 'failure', message: `This account has used its assistant allowance for now. Try again after ${resetAt}.` })
        return
      }
      turn.controller.signal.throwIfAborted()
      started = true
      tracked = options.operations?.turnStarted()
      send({ kind: 'event', event: { kind: 'started', turnId } })
      // the service, not the page, decides which model runs: an admin's switch reaches the conversation's next turn
      const target = options.factory.resolve === undefined ? params : await options.factory.resolve(params)
      const where = JSON.stringify([projectId, ref?.id, ref?.key])
      const key = JSON.stringify([where, target.provider, target.model])
      let handoff: unknown[] | null = null
      if (identity !== key) {
        // the same conversation moving to another model carries what it remembers with it
        if (agent !== null && where === place) handoff = agent.snapshot()
        else conversation = ref?.id ?? crypto.randomUUID().replaceAll('-', '')
        agent?.dispose()
        agent = null
        identity = key
        place = where
      }
      // a restored conversation was saved with the stopped turn in it, but the note went with the old agent
      if (agent === null && handoff === null) stoppedBefore = false
      if (agent === null) {
        await saving
        const restore = handoff ?? (ref === null ? null : await options.memory?.load(ref) ?? null)
        if (handoff !== null) options.logger.info(`assistant conversation moved to ${target.provider}/${target.model ?? 'default'}`)
        const created = await options.factory.create(target, call, ({ text }) => {
          if (active === null || active.controller.signal.aborted) return
          // the agent outlives the turn that created it: the turn timed is the running one
          active.firstTextMs ??= Date.now() - active.startedAt
          active.replied = true
          send({ kind: 'event', event: { kind: 'text', turnId: active.id, text } })
        }, restore ?? undefined, options.images, compacted)
        if (closed || turn.controller.signal.aborted) {
          created.dispose()
          return
        }
        agent = created
      }
      turnAgent = agent
      if (tracked !== undefined) options.operations?.turnModel(tracked, agent.model ?? params.model)
      await stopping
      turn.controller.signal.throwIfAborted()
      const note = stoppedBefore
      stoppedBefore = false
      await agent.prompt(note ? { ...params, text: `${STOPPED_NOTE}\n\n${params.text}` } : params,
        { signal: turn.closing.signal, admit: (tool, message) => {
          turn.message = message
          // text written before asking for a tool is not the reply, also when the tool never reaches call()
          turn.replied = false
          admit(turn, tool, message)
        }, sentBack: () => { reviewTail ??= setTimeout(() => close(turn, 'review'), REVIEW_TAIL_MS) } })
      // a closing turn is complete with the assistant's reply; one that ends without it leaves the creator the pause
      if (turn.limit !== undefined && !turn.replied) pause(turn, turn.limit)
      ok = !turn.controller.signal.aborted
    } catch (error) {
      if (!turn.controller.signal.aborted) {
        if (error instanceof ProviderLimited) {
          // keep the agent: the next prompt carries on from what this turn already did
          turn.resumable = true
          const after = error.until === null ? 'an operator adds an account' : new Date(error.until).toUTCString()
          send({ kind: 'event', event: { kind: 'error', turnId, message: `The assistant's accounts have all reached their usage limit. Try again after ${after}.`, resumable: true } })
        } else if (error instanceof ProviderRateLimited) {
          turn.resumable = true
          send({ kind: 'event', event: { kind: 'error', turnId, message: 'The provider is rate-limiting this account right now. Your work is kept: try again in a few minutes.', resumable: true } })
        } else if (started && turn.limit !== undefined) {
          // only the reply failed: paused, so the conversation stays for Continue
          pause(turn, turn.limit)
        } else if (started) send({ kind: 'event', event: { kind: 'error', turnId, message: 'The assistant could not finish. Check the service connection and provider sign-in, then retry.' } })
        else {
          options.operations?.rejected('unavailable')
          send({ kind: 'failure', message: 'The assistant allowance could not be checked. Try again shortly.' })
        }
      }
    } finally {
      clearTimeout(closer)
      clearTimeout(timer)
      clearTimeout(reviewTail)
      const cause = turn.cause ?? (closed ? 'disconnected' : undefined)
      turn.controller.abort()
      // A stopped, paused or cut-off turn stays in the conversation: its edits are in the scene, so the model has to
      // know about them, and the next message reads the same history from cache instead of rewriting it.
      const stopped = cause === 'cancelled' || cause === 'disconnected'
      const continues = !turn.discarded && (ok || turn.resumable || stopped)
      const keep = continues && ref !== null && options.memory !== undefined
      const snapshot = turnAgent !== null && (keep || (started && options.sessions !== undefined)) ? turnAgent.snapshot() : undefined
      let stored: Promise<MemorySaveResult | void> | undefined
      if (keep && snapshot !== undefined && options.memory !== undefined) {
        const memory = options.memory
        stored = saving.then(() => memory.save(ref, snapshot))
        saving = stored.then(() => {}, () => { options.logger.error('Assistant memory save failed') })
      }
      // a stopped or failed turn still paid for the calls it made
      const spent = turnAgent?.takeUsage()
      const review = turnAgent?.takeReview?.()
      const timing = turnAgent?.takeTiming?.()
      if (timing?.measurements) {
        const counts = timing.measurements.counts
        for (const step of turn.stepLog) {
          if (!step.validation) continue
          const key = 'browser.' + step.tool + '.' + step.validation.visibility + '.' + step.validation.clock
          counts[key + '.calls'] = (counts[key + '.calls'] ?? 0) + 1
          counts[key + '.ms'] = (counts[key + '.ms'] ?? 0) + step.toolMs
          if (step.validation.children) {
            for (const [field, value] of Object.entries(step.validation.children)) {
              const metric = 'children.' + field
              counts[metric] = (counts[metric] ?? 0) + value
            }
          }
          const render = step.validation.render
          if (render) {
            const prefix = 'render.' + step.tool + '.' + step.validation.visibility + '.' + render.focus + '.'
            const add = (name: string, n: number) => { counts[prefix + name] = (counts[prefix + name] ?? 0) + n }
            add('calls', 1)
            add('ms', render.elapsedMs)
            add('frames', render.frames)
            if (!step.ok) add('errors', 1)
            if (render.elapsedMs >= 500) {
              add('eligible', 1)
              if (render.maxGapMs >= 500) add('gap500', 1)
            }
          }
          if (!step.ok) counts[key + '.errors'] = (counts[key + '.errors'] ?? 0) + 1
        }
      }
      const outcome: AssistantTurnOutcome = ok ? 'completed' : cause ?? 'failed'
      const summary = {
        ms: Date.now() - startedAt, outcome, limit: turn.limit, model: turnAgent?.model ?? params.model,
        responseModel: spent?.responseModel, firstTextMs: turn.firstTextMs, ...turn.tools, usage: spent, timing
      }
      if (started && timing?.measurements) options.logger.info('assistant measurements ' + JSON.stringify(measurementRow(summary)))
      if (started && options.sessions !== undefined) {
        const sessions = options.sessions
        const record = {
          turnId, projectId, conversation, startedAt: new Date(startedAt).toISOString(), endedAt: new Date().toISOString(),
          ...summary, prompt: params.text, steps: turn.stepLog, ...review === undefined ? {} : { review }
        }
        void sessions.record(record, snapshot).catch(() => { options.logger.error('Assistant session log write failed') })
      }
      // a slow turn shows where it went: no prompt or scene content, only shape and timing
      options.logger.info(`assistant turn=${turnId} model=${turnAgent?.model ?? params.model ?? 'unknown'} ms=${Date.now() - startedAt} ok=${ok} steps=${turn.steps}` +
        (turn.limit === undefined ? '' : ` limit=${turn.limit}`) + (timing === undefined ? '' : ` ${timingLine(timing)}`))
      if (tracked !== undefined) {
        options.operations?.turnFinished(tracked, { outcome, ...turn.tools, usage: spent })
      }
      if (spent !== undefined && options.usage !== undefined) {
        await options.usage.record(spent.cost).catch(() => { options.logger.error('Assistant usage could not be recorded') })
      }
      if (turn.discarded || (!ok && (!(turn.resumable || stopped) || closed))) {
        agent?.dispose()
        agent = null
      } else if (cause === 'cancelled') stoppedBefore = true
      const kept = stored === undefined ? undefined : await stored.catch(() => undefined)
      if (kept === 'trimmed' || kept === 'too_large' || kept === 'full') {
        options.logger.info(`assistant memory turn=${turnId} kept=${kept}`)
      }
      const notKept = kept === undefined ? undefined : NOT_KEPT_NOTE[kept]
      if (started && notKept !== undefined) send({ kind: 'event', event: { kind: 'text', turnId, text: `\n\n_${notKept}_` } })
      active = null
      // the browser sees what a turn cost only where sessions are recorded for study, never in production use
      const usage = options.sessions === undefined || spent?.tokens === undefined ? undefined
        : { ...spent.tokens, cost: spent.cost, calls: spent.calls ?? 0 }
      if (started) send({ kind: 'event', event: { kind: 'done', turnId, ok, ...(usage === undefined ? {} : { usage }) } })
    }
  }

  return {
    isRunning: () => active !== null,
    receive(message: unknown): void {
      if (closed || !object(message)) return
      if (message.kind === 'result') {
        if (typeof message.callId !== 'string' || typeof message.turnId !== 'string' ||
          typeof message.ok !== 'boolean' || typeof message.text !== 'string') return
        const request = pending.get(message.callId)
        if (request?.turnId !== message.turnId || active?.id !== message.turnId) return
        // too large to pass on, but the call is over: dropped, it would wait out its timeout, 15 minutes for a phone check
        const tooLarge = message.text.length > 600_000
        const ok = message.ok && !tooLarge
        const text = tooLarge
          ? `${request.tool} ran, but its result was not returned: it is ${message.text.length.toLocaleString('en-US')} characters and the service takes 600,000. ` +
            'Read the outcome with a smaller request instead of repeating the call.'
          : message.text
        const counted = resultChars(request.tool, ok, text, request.writerOnly)
        // a read for the code review goes to the reviewer's own request, never into the assistant's context: the
        // reading limit is the assistant's, so the review's reads (bounded on their own) neither count nor close the turn
        if (request.by === 'reviewer') {
          request.finish(ok, text, counted)
          return
        }
        const validation = validationSample(request.tool, message.validation)
        active.chars += counted
        tally(active, request.tool, active.chars <= MAX_TURN_RESULT_CHARS && ok, text)
        if (active.chars > MAX_TURN_RESULT_CHARS) {
          request.finish(false, closingNote('reading', true), counted, validation)
          if (!request.writerOnly) active.told ??= active.message
          close(active, 'reading')
          return
        }
        request.finish(ok, text, counted, validation)
        return
      }
      if (message.kind === 'stop' && message.turnId === active?.id) { abort(); return }
      if (message.kind === 'reset') {
        if (active !== null) { active.discarded = true; abort(); return }
        agent?.dispose()
        agent = null
        identity = ''
        place = ''
        return
      }
      if (message.kind === 'forget') {
        if (typeof message.id !== 'string' || !MEMORY_ID.test(message.id)) return
        if (active !== null) { active.discarded = true; abort() }
        agent?.dispose()
        agent = null
        identity = ''
        place = ''
        const memory = options.memory
        if (memory !== undefined) saving = saving.then(() => memory.forget(message.id as string)).catch(() => { options.logger.error('Assistant memory deletion failed') })
        return
      }
      if (message.kind !== 'prompt') return
      const ref = parseMemory(message.memory)
      const params = parsePrompt(message.params)
      if (typeof message.turnId !== 'string' || !ASSISTANT_ID.test(message.turnId) ||
        typeof message.projectId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(message.projectId) || params === null ||
        ref === undefined) {
        options.operations?.rejected('invalid')
        send({ kind: 'failure', message: 'Invalid prompt. Use up to four images, at most 2 MB each.' })
        return
      }
      const allowed = active !== null ? 'A turn is already running.' : options.allowTurn()
      if (allowed !== true) {
        options.operations?.rejected(active !== null ? 'busy' : 'limited')
        send({ kind: 'failure', message: allowed })
        return
      }
      running = prompt(message.turnId, message.projectId, params, ref)
    },
    async close(): Promise<void> {
      closed = true
      abort(undefined, false, 'disconnected')
      await Promise.all([running, stopping])
      agent?.dispose()
      agent = null
      await saving
    }
  }
}
