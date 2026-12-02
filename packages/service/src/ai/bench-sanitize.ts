// A recording cut down to what bench-counts.ts reads, so it can be kept as a fixture or passed around. Recordings hold
// the creator's wallet, their words, machine paths and screenshots, so nothing is copied unless it is named here: a
// number, a tool or request name, a rule id, a time. Text and pictures keep their place and lose their content.
import type { AssistantTurnOutcome } from '../../../contract/src/analytics.ts'
import { DEFAULT_SCORED, scoredIn, type CountOptions } from './bench-counts.ts'
import type { StepRecord, TurnRecord } from './session-log.ts'
import type { TurnLimit } from './types.ts'

type Json = Record<string, unknown>

const record = (value: unknown): value is Json => value !== null && typeof value === 'object' && !Array.isArray(value)
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : []
const OUTCOMES: readonly AssistantTurnOutcome[] = ['completed', 'failed', 'cancelled', 'disconnected', 'timed_out']
const LIMITS: readonly TurnLimit[] = ['reading', 'time', 'review']
const NAME = /^[A-Za-z_][A-Za-z0-9_]{0,39}$/
const HEX = /^(0x)?[0-9a-f]{16,}$/i
const name = (value: unknown): string | undefined => typeof value === 'string' && NAME.test(value) && !HEX.test(value) ? value : undefined
const numeric = (value: unknown): number | undefined => typeof value === 'number' && Number.isFinite(value) ? value : undefined
const time = (value: unknown): string | undefined => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(Date.parse(value)).toISOString() : undefined

function numbers(value: unknown, keys: readonly string[]): Json {
  const source = record(value) ? value : {}
  return Object.fromEntries(keys.flatMap((key) => numeric(source[key]) === undefined ? [] : [[key, source[key]]]))
}

function parsed(text: string): Json | null {
  try {
    const value: unknown = JSON.parse(text)
    return record(value) ? value : null
  } catch { return null }
}

/** Of a game state, only whether each scoring counter is above zero: its other keys can be a player's name or wallet. */
function counters(state: unknown, scored: readonly string[]): Json {
  return Object.fromEntries(scored.filter((counter) => scoredIn(state, new Set([counter.toLowerCase()]))).map((counter) => [counter, 1]))
}

const levels = (check: unknown): Json | undefined => record(check) && Array.isArray(check.findings)
  ? { findings: check.findings.map((finding) => ({ level: record(finding) ? name(finding.level) : undefined })) }
  : undefined

function request(value: unknown): Json | undefined {
  if (!record(value)) return undefined
  const type = name(value.type)
  return type === 'batch' ? { type, requests: list(value.requests).map((item) => ({ type: record(item) ? name(item.type) : undefined })) } : { type }
}

function result(tool: string, asked: Json | undefined, text: string, scored: readonly string[]): Json | null {
  const answer = parsed(text)
  if (answer === null) return null
  if (tool === 'playtest') {
    return { ...(typeof answer.ok === 'boolean' ? { ok: answer.ok } : {}), ...(record(answer.game) ? { game: { state: counters(answer.game.state, scored) } } : {}) }
  }
  if (tool === 'mobile_check') {
    return { passed: answer.passed === true, issues: list(answer.issues).map((issue) => ({ rule: record(issue) ? name(issue.rule) : undefined })) }
  }
  if (tool !== 'scene_request' || asked === undefined) return null
  if (asked.type === 'check') return levels(answer) ?? null
  if (asked.type !== 'batch') return null
  const types = list(asked.requests).map((item) => record(item) ? item.type : undefined)
  return { results: list(answer.results).map((item, i) => ({
    ok: record(item) && item.ok === true,
    ...(types[i] === 'check' && record(item) ? { result: levels(item.result) } : {})
  })) }
}

export function sanitizeTurns(turns: TurnRecord[]): TurnRecord[] {
  return turns.map((turn, i) => ({
    turnId: `turn-${i + 1}`, projectId: 'project', conversation: '0'.repeat(32),
    startedAt: time(turn.startedAt) ?? '', endedAt: time(turn.endedAt) ?? '', ms: numeric(turn.ms) ?? 0,
    ...(numeric(turn.firstTextMs) === undefined ? {} : { firstTextMs: turn.firstTextMs }),
    outcome: OUTCOMES.find((outcome) => outcome === turn.outcome) ?? 'failed',
    ...(LIMITS.some((limit) => limit === turn.limit) ? { limit: turn.limit } : {}),
    prompt: '',
    steps: list(turn.steps).filter(record).map((step): StepRecord => ({
      n: numeric(step.n) ?? 0, tool: name(step.tool) ?? 'tool', thinkMs: numeric(step.thinkMs) ?? 0, toolMs: numeric(step.toolMs) ?? 0,
      ok: step.ok === true, chars: numeric(step.chars) ?? 0, ...numbers(step, ['counted', 'tokensBefore', 'tokensAfter'])
    })),
    toolCalls: numeric(turn.toolCalls) ?? 0, failedToolCalls: numeric(turn.failedToolCalls) ?? 0,
    builds: numeric(turn.builds) ?? 0, failedBuilds: numeric(turn.failedBuilds) ?? 0,
    ...(turn.usage === undefined ? {} : { usage: {
      cost: numeric(turn.usage.cost) ?? 0, calls: numeric(turn.usage.calls) ?? 0, unreported: numeric(turn.usage.unreported) ?? 0,
      ...(turn.usage.tokens === undefined ? {} : { tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, ...numbers(turn.usage.tokens, ['input', 'output', 'cacheRead', 'cacheWrite']) } })
    } })
  }))
}

/** `scored` as bench-counts.ts takes it: the counters to keep must be named before the rest of a game state is dropped. */
export function sanitizeTranscript(entries: unknown[], options: CountOptions = {}): Json[] {
  const scored = (options.scored ?? DEFAULT_SCORED).filter((counter) => name(counter) !== undefined)
  const kept: Json[] = []
  const calls = new Map<string, { id: string; tool: string; request: Json | undefined }>()
  for (const entry of entries) {
    if (!record(entry)) continue
    const timestamp = time(entry.timestamp)
    if (timestamp === undefined) continue
    if (entry.type === 'compaction') {
      kept.push({ type: 'compaction', timestamp, usage: numbers(entry.usage, ['output']) })
      continue
    }
    const message = entry.type === 'message' && record(entry.message) ? entry.message : null
    if (message === null) continue
    const parts = list(message.content).filter(record)
    if (message.role === 'assistant') {
      const content: Json[] = []
      for (const part of parts) {
        if (part.type === 'text' && typeof part.text === 'string' && part.text.trim() !== '') content.push({ type: 'text', text: `(${part.text.length} characters)` })
        if (part.type !== 'toolCall' || typeof part.id !== 'string') continue
        const tool = name(part.name) ?? 'tool'
        const args = record(part.arguments) ? part.arguments : {}
        const call = { id: `call-${calls.size + 1}`, tool, request: request(args.request) }
        calls.set(part.id, call)
        content.push({ type: 'toolCall', id: call.id, name: tool, arguments: {
          ...(call.request === undefined ? {} : { request: call.request }),
          ...(name(args.action) === undefined ? {} : { action: args.action }),
          ...(Array.isArray(args.steps) ? { steps: args.steps.map((step) => ({ action: record(step) ? name(step.action) : undefined })) } : {})
        } })
      }
      kept.push({ type: 'message', timestamp, message: { role: 'assistant', timestamp: numeric(message.timestamp), usage: numbers(message.usage, ['output']), content } })
      continue
    }
    if (message.role !== 'toolResult') continue
    const call = calls.get(String(message.toolCallId))
    if (call === undefined) continue
    const text = parts.filter((part) => part.type === 'text').map((part) => String(part.text)).join('')
    const answer = result(call.tool, call.request, text, scored)
    kept.push({ type: 'message', timestamp, message: {
      role: 'toolResult', toolCallId: call.id, toolName: call.tool, isError: message.isError === true, timestamp: numeric(message.timestamp),
      content: [
        ...parts.filter((part) => part.type === 'image').map(() => ({ type: 'image', mimeType: 'image/jpeg', data: '' })),
        ...(answer === null ? [] : [{ type: 'text', text: JSON.stringify(answer) }])
      ]
    } })
  }
  return kept
}
