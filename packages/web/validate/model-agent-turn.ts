import fs from 'node:fs/promises'
import path from 'node:path'
import { connectDevtoolsCli } from './devtools-cli.ts'
import { connectPreview, type PreviewConnection } from './preview-cdp.mjs'
import { createPiFactory } from '../../service/src/ai/pi.ts'
import { createSkillsComponent } from '../../service/src/adapters/skills.ts'
import { ASSISTANT_EFFORT, ASSISTANT_MAX_IMAGE_BYTES, ASSISTANT_MODEL, isCatalogSearch } from '../../contract/src/assistant.ts'
import type { BrowserToolName } from '../../contract/src/assistant.ts'
import { createToolQueue } from '../../contract/src/assistant-queue.ts'

const [configPath] = process.argv.slice(2)
const config = JSON.parse(await fs.readFile(configPath, 'utf8')) as {
  verifyPlay?: boolean
  auth: string; cdp?: string; url?: string; out: string; prompt: string; variant: string; source?: string; referenceJpeg?: string; timeoutMs?: number; frame?: string; kind?: 'model' | 'game'; devtools?: { cli: string; pageId: string; canvasUid: string }
}
if (!config.devtools && (!config.cdp || !(config.frame ?? config.url))) throw new Error('Set devtools or cdp and frame/url for the open benchmark scene.')
const frame: PreviewConnection = config.devtools ? connectDevtoolsCli(config.devtools) : await connectPreview(config.cdp!, (config.frame ?? config.url)!)
const skills = await createSkillsComponent()
const factory = await createPiFactory(config.auth, ASSISTANT_MODEL, undefined, skills, { info: (message) => console.log(message) }, undefined, { codeReview: { mode: 'off' } })
const providers = await factory.providers()
if (!providers.some((provider) => provider.id === 'claude' && provider.available)) throw new Error('Sign in to the editor service before running the model benchmark.')
const tools: Array<{ name: string; args: unknown; startedMs: number; durationMs?: number; error?: string; result?: unknown }> = []
const placements: Array<{ source: 'generated' | 'catalog'; model: string; id: string; elapsedMs: number }> = []
let answer = ''
const startedAt = new Date().toISOString()
const started = performance.now()
let firstModelMs: number | undefined
const context = await frame.evaluate(async () => {
  const automation = (window as unknown as { __dclEditorAutomation?: { tool(name: string, args: Record<string, unknown>): Promise<string> } }).__dclEditorAutomation
  if (automation !== undefined) {
    const scene = await automation.tool('scene_request', { request: { type: 'outline' } })
    const files = await automation.tool('list_files', {})
    return `The existing project is open in the web editor in edit mode.\nScene: ${scene}\nProject files: ${files}`
  }
  const probe = (window as unknown as { __modelProbe: { context(): Promise<string> } }).__modelProbe
  return probe.context()
})
async function readReference(file: string) {
  const name = path.basename(file)
  if (name.startsWith('.env') || !/\.jpe?g$/i.test(name)) throw new Error('referenceJpeg must name a JPEG file.')
  const source = path.resolve(path.dirname(configPath), file)
  if ((await fs.stat(source)).size > ASSISTANT_MAX_IMAGE_BYTES) throw new Error('Reference exceeds the assistant attachment limit.')
  const jpeg = await fs.readFile(source)
  if (jpeg.length > ASSISTANT_MAX_IMAGE_BYTES || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff) {
    throw new Error('Invalid reference JPEG.')
  }
  return { name, dataUrl: `data:image/jpeg;base64,${jpeg.toString('base64')}` }
}
const images = config.referenceJpeg === undefined ? undefined : [await readReference(config.referenceJpeg)]
const params = { provider: 'claude' as const, model: ASSISTANT_MODEL, text: config.prompt, context, images }
const runBrowser = async (name: BrowserToolName, args: Record<string, unknown>, signal?: AbortSignal): Promise<string> => {
  const call: typeof tools[number] = { name, args, startedMs: performance.now() - started }
  tools.push(call)
  console.log(`tool ${name} ${typeof args.label === 'string' ? args.label : ''}`)
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    signal?.throwIfAborted()
    const remaining = config.timeoutMs === undefined ? undefined : config.timeoutMs - call.startedMs
    if (remaining !== undefined && remaining <= 0) throw new Error('The benchmark deadline expired before this browser tool started.')
    const operation = frame.evaluate(async ({ name, args }) => {
      const automation = (window as unknown as { __dclEditorAutomation?: { tool(name: string, args: Record<string, unknown>): Promise<string> } }).__dclEditorAutomation
      if (automation !== undefined) return automation.tool(name, args)
      const probe = (window as unknown as { __modelProbe: { run(name: string, args: Record<string, unknown>): Promise<string> } }).__modelProbe
      return probe.run(name, args)
    }, { name, args }, remaining ?? 0)
    const result = remaining === undefined ? await operation : await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => reject(new Error('The benchmark turn deadline expired during a browser tool.')), remaining)
      })
    ])
    call.durationMs = performance.now() - started - call.startedMs
    call.result = JSON.parse(result)
    const recordModels = (value: unknown): void => {
      if (value === null || typeof value !== 'object') return
      const record = value as Record<string, unknown>
      if (typeof record.model === 'string' && typeof record.id === 'string') {
        const elapsedMs = performance.now() - started
        firstModelMs ??= elapsedMs
        placements.push({ source: typeof record.script === 'string' ? 'generated' : 'catalog', model: record.model, id: record.id, elapsedMs })
      }
      if (Array.isArray(record.results)) {
        for (const item of record.results) {
          if (item !== null && typeof item === 'object') recordModels((item as Record<string, unknown>).result)
        }
      }
    }
    if (name === 'scene_request') recordModels(call.result)
    return result
  } catch (error) {
    call.durationMs = performance.now() - started - call.startedMs
    call.error = error instanceof Error ? error.message : String(error)
    console.log(`tool failed ${name}: ${call.error.slice(0, 400)}`)
    throw error
  } finally {
    clearTimeout(timeout)
  }
}
// Match the service connection: searches may overlap, but project edits run in order.
const browserCalls = createToolQueue()
const agent = await factory.create(params, (name, args, signal) => browserCalls.run(isCatalogSearch(name, args), () => runBrowser(name, args, signal)), (event) => { answer += event.text })
const timer = config.timeoutMs === undefined ? undefined : setTimeout(() => { void agent.abort() }, config.timeoutMs)
let failure: string | undefined
try {
  await agent.prompt(params)
  if (config.kind !== 'game' && firstModelMs === undefined) failure = 'The assistant finished without placing a model.'
} catch (error) {
  failure = error instanceof Error ? error.message : String(error)
} finally {
  clearTimeout(timer)
  await fs.mkdir(config.out, { recursive: true })
  const totalMs = performance.now() - started
  let imageIndex = 0
  const stripImages = async (value: unknown): Promise<unknown> => {
    if (Array.isArray(value)) return Promise.all(value.map(stripImages))
    if (value === null || typeof value !== 'object') return value
    const record = value as Record<string, unknown>
    if (images && record.type === 'image' && record.mimeType === 'image/jpeg' && typeof record.data === 'string' &&
      images[0].dataUrl === `data:image/jpeg;base64,${record.data}`) return { ...record, data: images[0].name }
    if (record.mimeType === 'image/jpeg' && typeof record.image === 'string') {
      const file = `view-${++imageIndex}.jpg`
      await fs.writeFile(path.join(config.out, file), Buffer.from(record.image, 'base64'))
      return { ...record, image: file }
    }
    return Object.fromEntries(await Promise.all(Object.entries(record).map(async ([key, item]) => [key, await stripImages(item)])))
  }
  const report = { kind: config.kind ?? 'model', variant: config.variant, source: config.source ?? 'code', model: agent.model, effort: ASSISTANT_EFFORT,
    toolOrdering: 'serial-except-catalog-search', reference: images?.[0].name, prompt: config.prompt, startedAt, timeoutMs: config.timeoutMs, totalMs, firstModelMs, placements, failure,
    usage: agent.takeUsage(), answer, tools: await stripImages(tools) }
  await fs.writeFile(path.join(config.out, 'turn.json'), JSON.stringify(report, null, 2))
  await fs.writeFile(path.join(config.out, 'session.json'), JSON.stringify(await stripImages(agent.snapshot()), null, 2))
  if (config.kind === 'game' && config.verifyPlay && !failure) {
    const playtest = (action: 'start' | 'stop') => frame.evaluate(async (step) => {
      const automation = (window as unknown as { __dclEditorAutomation: { tool(name: string, args: Record<string, unknown>): Promise<string> } }).__dclEditorAutomation
      return automation.tool('playtest', { action: step, label: 'Measure launch' })
    }, action, 0)
    try {
      const play: unknown = JSON.parse(await playtest('start'))
      const sendToPlayMs = performance.now() - started
      await fs.writeFile(path.join(config.out, 'summary.json'), JSON.stringify({ assistantMs: totalMs, sendToPlayMs, play }))
    } catch {
      await fs.writeFile(path.join(config.out, 'summary.json'), JSON.stringify({ assistantMs: totalMs, failed: true }))
      process.exitCode = 1
    } finally {
      await playtest('stop').catch(() => { process.exitCode = 1 })
    }
  }
  agent.dispose()
  frame.close()
  console.log(JSON.stringify({ totalMs, firstModelMs, calls: tools.length, errors: tools.filter((call) => call.error).length, failure }))
}
if (failure !== undefined) process.exitCode = 1
