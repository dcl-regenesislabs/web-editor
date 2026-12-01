// Models written in parallel. The assistant places stand-ins and hands each a brief; every brief goes to its own
// model call, a few at a time, and each stand-in turns into its model when that call's script builds. The
// assistant goes on with other work meanwhile: what the builds did reaches it with its later tool results, and
// anything that looks at the scene waits for them.
import { normalizeContext, Type, uuidv7 } from '@earendil-works/pi-ai'
import type { Api, Model } from '@earendil-works/pi-ai'
import type { AgentSession, ModelRuntime, ToolDefinition } from '@earendil-works/pi-coding-agent'
import { ASSISTANT_EFFORT, object } from '../../../contract/src/assistant.ts'
import { ASSISTANT_PROMPT } from '../../../contract/src/assistant-prompt.ts'
import type { BrowserCall } from './types.ts'

export const MAX_MODEL_BUILDS = 16
const DEFAULT_AT_ONCE = 4
// a script the editor refused gets its reason once
const ATTEMPTS = 2

function buildRules(): string {
  const from = ASSISTANT_PROMPT.indexOf('code is a function body')
  const to = ASSISTANT_PROMPT.indexOf('When the creator asks for one specific thing')
  if (from < 0 || to < from) throw new Error('The model-building rules moved in the assistant prompt.')
  return ASSISTANT_PROMPT.slice(from, to).trim()
}

/** What a model writer is told: the same building rules the assistant has, and nothing of the scene. */
export const MODEL_WRITER_PROMPT = `You write one three.js model script for a Decentraland scene, from a brief. Reply with the script
only: the function body, no code fence, no explanation. Keep to the size the brief gives. The scene shares one
budget between every piece, so two limits are hard: stay under the triangle count the brief gives (few segments on
round parts, no hidden faces, no detail smaller than a hand), and use only the materials the style names, written
exactly as the style writes them (same name, colour, roughness and metalness, so each is one material for the whole
scene). Make no other material.

The script: ${buildRules()}`

export interface WriterUsage { cost: number; input: number; output: number; cacheRead: number; cacheWrite: number }
export interface WriterTurn { role: 'user' | 'assistant'; text: string }
/** One model call: the conversation so far in, the script out. */
export type ModelWriter = (turns: WriterTurn[], signal: AbortSignal) => Promise<{ text: string; usage: WriterUsage }>

// only the web assistant has build_models, so its routing is not in the prompt both assistants share
export const MODEL_BUILDS_RULE = `Models built in code, two or more: place a stand-in for each piece, then call build_models once with a brief for
each and one shared style, instead of writing their scripts yourself. The scripts are written in parallel and each
stand-in turns into its model as its build lands, so go straight on to the behaviours, sounds and HUD; the results
reach you with your later tool results. Write a buildModel script yourself only for a single model, or to fix one.`

/** A writer is one more request of the conversation's model, through the session's own stream: its hooks credit
 *  the account that served it. */
export function sessionWriter(runtime: ModelRuntime, model: Model<Api>, session: () => AgentSession | undefined): ModelWriter {
  return async (turns, signal) => {
    const current = session()
    if (current === undefined) throw new Error('No assistant session yet')
    const auth = await runtime.getAuth(model, { signal })
    const headers = auth?.auth.headers === undefined ? undefined : Object.fromEntries(Object.entries(auth.auth.headers)
      .filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
    const baseUrl = auth?.auth.baseUrl
    const empty = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }
    const reply = await (await current.agent.streamFunction(baseUrl === undefined ? model : { ...model, baseUrl }, normalizeContext({
      systemPrompt: MODEL_WRITER_PROMPT,
      messages: turns.map((turn) => turn.role === 'user'
        ? { role: 'user' as const, content: [{ type: 'text' as const, text: turn.text }], timestamp: Date.now() }
        : {
            role: 'assistant' as const, content: [{ type: 'text' as const, text: turn.text }], api: model.api, provider: model.provider, model: model.id,
            usage: empty, stopReason: 'stop' as const, timestamp: Date.now()
          })
    }), { signal, apiKey: auth?.auth.apiKey, headers, env: auth?.env, reasoning: ASSISTANT_EFFORT, cacheRetention: 'none', sessionId: uuidv7() })).result()
    if (reply.stopReason === 'error' || reply.stopReason === 'aborted') throw new Error(reply.errorMessage ?? 'the model call failed')
    const usage = reply.usage
    return {
      text: reply.content.flatMap((part) => part.type === 'text' ? [part.text] : []).join(''),
      usage: { cost: usage.cost.total, input: usage.input, output: usage.output, cacheRead: usage.cacheRead, cacheWrite: usage.cacheWrite }
    }
  }
}

export interface BuildResult { into: string; ok: boolean; detail: string; ms: number; attempts: number }

const MAX_PIECE_MATERIALS = 3
// a build a little over its share is kept; one far over is sent back
const OVER = 1.15

// why a build that the editor accepted is still over this piece's share of the scene, or null
function overShare(result: string, triangles: number): string | null {
  try {
    const parsed: unknown = JSON.parse(result)
    const stats = object(parsed) && object(parsed.stats) ? parsed.stats : {}
    const over: string[] = []
    if (typeof stats.triangles === 'number' && stats.triangles > triangles * OVER) over.push(`${stats.triangles} triangles (this piece may use ${triangles})`)
    if (typeof stats.materials === 'number' && stats.materials > MAX_PIECE_MATERIALS) over.push(`${stats.materials} materials (a piece may use ${MAX_PIECE_MATERIALS})`)
    return over.length === 0 ? null : over.join(' and ')
  } catch {
    return null
  }
}

export interface ModelBuilds {
  tool: ToolDefinition
  /** Resolves when no build is running or waiting. */
  settled(): Promise<void>
  /** What finished since the last report, for the assistant; null when nothing did. */
  takeReport(): string | null
  /** What the writers cost since the last call, with how many model calls they made. */
  takeUsage(): WriterUsage & { calls: number }
  /** Stops the writers; builds already sent to the editor finish there. */
  abort(): void
}

function scriptOf(reply: string): string {
  const fenced = /```(?:\w+)?\n([\s\S]*?)```/.exec(reply)
  return (fenced === null ? reply : fenced[1]).trim()
}

function summary(result: string): string {
  try {
    const parsed: unknown = JSON.parse(result)
    if (!object(parsed)) return 'built'
    const stats = object(parsed.stats) ? parsed.stats : {}
    const warnings = Array.isArray(parsed.warnings) ? parsed.warnings.filter((w): w is string => typeof w === 'string') : []
    return `built (${String(stats.triangles ?? '?')} triangles, ${String(stats.materials ?? '?')} materials, ${String(parsed.kb ?? '?')} kb)` +
      (warnings.length > 0 ? `; ${warnings.join('; ')}` : '')
  } catch {
    return 'built'
  }
}

const STARTED = (count: number): string => `Started ${count} model build${count === 1 ? '' : 's'}. Each stand-in turns into its model when its build ` +
  'lands, a few at a time. Go on with other work now (scripts, sounds, settings): the results arrive with your later tool results, ' +
  'and view, playtest, mobile_check and ui_layout wait for the builds. Do not build these models yourself meanwhile.'

export function createModelBuilds(options: {
  write: ModelWriter
  call: BrowserCall
  logger?: { info(message: string): void }
  atOnce?: number
}): ModelBuilds {
  const atOnce = options.atOnce ?? DEFAULT_AT_ONCE
  const waiting: Array<() => Promise<void>> = []
  const finished: BuildResult[] = []
  let running = 0
  let idle: Array<() => void> = []
  let controller = new AbortController()
  let spent: WriterUsage & { calls: number } = { cost: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 }

  function charge(usage: WriterUsage): void {
    spent = {
      cost: spent.cost + usage.cost, input: spent.input + usage.input, output: spent.output + usage.output,
      cacheRead: spent.cacheRead + usage.cacheRead, cacheWrite: spent.cacheWrite + usage.cacheWrite, calls: spent.calls + 1
    }
  }

  async function build(into: string, brief: string, triangles: number, style: string, signal: AbortSignal): Promise<BuildResult> {
    const started = Date.now()
    const turns: WriterTurn[] = [{ role: 'user', text: `Style and materials, shared by every piece: ${style}\n\nBuild: ${into}. ${brief}\nLimits: at most ${triangles} triangles and ${MAX_PIECE_MATERIALS} materials.` }]
    let detail = ''
    for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
      let code: string
      try {
        const reply = await options.write([...turns], signal)
        charge(reply.usage)
        code = scriptOf(reply.text)
        if (code === '') throw new Error('the writer answered with no script')
        turns.push({ role: 'assistant', text: reply.text })
      } catch (error) {
        return { into, ok: false, detail: `its script was not written (${error instanceof Error ? error.message : String(error)})`, ms: Date.now() - started, attempts: attempt }
      }
      try {
        const result = await options.call('scene_request', { request: { type: 'buildModel', into, code }, label: `Building ${into}`.slice(0, 80) }, signal)
        const over = overShare(result, triangles)
        // the lighter rebuild replaces this one; the last try stays, and the assistant is told it is heavy
        if (over === null || attempt === ATTEMPTS) {
          return { into, ok: true, detail: summary(result) + (over === null ? '' : `; OVER its share: ${over}`), ms: Date.now() - started, attempts: attempt }
        }
        turns.push({ role: 'user', text: `That built, but it is over this piece's share of the scene: ${over}. Reply with the whole script again, simpler.` })
        continue
      } catch (error) {
        detail = error instanceof Error ? error.message : String(error)
        if (signal.aborted) break
        turns.push({ role: 'user', text: `The editor refused that script: ${detail}\nReply with the whole corrected script.` })
      }
    }
    return { into, ok: false, detail: `the editor refused its script: ${detail}`, ms: Date.now() - started, attempts: ATTEMPTS }
  }

  function pump(): void {
    while (running < atOnce && waiting.length > 0) {
      const next = waiting.shift()
      if (next === undefined) break
      running++
      void next().finally(() => {
        running--
        pump()
        if (running === 0 && waiting.length === 0) {
          for (const resolve of idle) resolve()
          idle = []
        }
      })
    }
  }

  const tool: ToolDefinition = {
    name: 'build_models', label: 'Build models',
    description: 'Have several models built in code at once, each by its own writer, while you go on working. First place a stand-in ' +
      'primitive for each piece with its final name, position and footprint. models: one {into, brief, triangles} per stand-in; ' +
      'brief says what it is, its size in metres, its parts and which way it faces (-z is the front of an unturned model), in two ' +
      'or three sentences: the writer sees only the brief and the style, never the scene. triangles is this piece\'s share of the ' +
      'scene\'s triangle limit (10,000 per parcel, for everything in it): add up what the scene will hold and leave room, a small ' +
      'prop 150–400, a piece of furniture 600–1,500; a build over its share is sent back once. style: one art direction and ' +
      'the whole palette, each material written out exactly as code (addons.material(name,{color}) for the two to four scanned ' +
      'surfaces, new THREE.MeshStandardMaterial({color,roughness}) for each flat colour): writers use only these, at most ' +
      `${MAX_PIECE_MATERIALS} a piece, so the scene stays inside its material and texture limits; keep the palette to a dozen. ` +
      `Up to ${MAX_MODEL_BUILDS} models a call. Use it whenever two or more pieces need a built model; keep buildModel for ` +
      'one model, or to fix one of these afterwards by editing its saved script. Never run it again for pieces it already built.',
    parameters: Type.Object({
      style: Type.String(),
      models: Type.Array(Type.Object({ into: Type.String(), brief: Type.String(), triangles: Type.Integer({ minimum: 50, maximum: 8000 }) }),
        { minItems: 1, maxItems: MAX_MODEL_BUILDS })
    }),
    execute: async (_id, args) => {
      if (!object(args) || typeof args.style !== 'string' || !Array.isArray(args.models)) throw new Error('build_models needs style and models.')
      const models = args.models.filter((item): item is { into: string; brief: string; triangles: number } =>
        object(item) && typeof item.into === 'string' && item.into.trim() !== '' && typeof item.brief === 'string' && item.brief.trim() !== '' &&
        typeof item.triangles === 'number' && item.triangles >= 50 && item.triangles <= 8000)
      if (models.length === 0 || models.length !== args.models.length) throw new Error('Each model needs into (the stand-in\'s name), a brief and triangles (50–8000).')
      if (new Set(models.map((item) => item.into.trim().toLowerCase())).size !== models.length) throw new Error('Two models name the same stand-in.')
      const style = args.style
      const signal = controller.signal
      for (const { into, brief, triangles } of models) {
        waiting.push(async () => {
          const result = await build(into, brief, triangles, style, signal)
          options.logger?.info(`assistant model build into=${JSON.stringify(into)} ok=${result.ok} attempts=${result.attempts} ms=${result.ms}`)
          finished.push(result)
        })
      }
      pump()
      return { content: [{ type: 'text', text: STARTED(models.length) }], details: {} }
    }
  }

  return {
    tool,
    settled: () => running === 0 && waiting.length === 0 ? Promise.resolve() : new Promise((resolve) => { idle.push(resolve) }),
    takeReport() {
      if (finished.length === 0) return null
      const lines = finished.splice(0).map((result) => result.ok
        ? `- "${result.into}": ${result.detail}`
        : `- "${result.into}": NOT built, ${result.detail}. It is still a stand-in: build it yourself with buildModel.`)
      const left = running + waiting.length
      return `[Model builds finished]\n${lines.join('\n')}${left > 0 ? `\n${left} still building.` : '\nAll model builds are done: view them and fix what looks off.'}`
    },
    takeUsage() {
      const taken = spent
      spent = { cost: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0, calls: 0 }
      return taken
    },
    abort() {
      waiting.length = 0
      controller.abort()
      controller = new AbortController()
      if (running > 0) return
      for (const resolve of idle) resolve()
      idle = []
    }
  }
}
