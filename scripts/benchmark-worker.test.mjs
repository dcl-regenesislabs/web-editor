import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { expect, it, onTestFinished } from 'vitest'
import { decodePreviewId } from '../packages/scene-compiler/src/preview-ids.ts'
import { runWorker } from './benchmark-worker.mjs'
import { localRealm } from './capture/local-realm.mjs'

const selected = 'gpt-6-astra'
const descriptor = { endpoint: 'http://192.168.40.1:7801/responses', ticket: 'a'.repeat(64) }
const revision = 'a'.repeat(40)
const runtime = '0.1.0-commit-abc'

function fixture() {
  const tmp = mkdtempSync(join(tmpdir(), 'benchmark-worker-'))
  onTestFinished(() => rmSync(tmp, { recursive: true, force: true }))
  const state = {
    head: revision, dirty: '', ready: join(tmp, 'benchmark-ready.json'), calls: [],
    version: join(tmp, '.engine-version'), relay: JSON.stringify(descriptor), inputs: [],
    plan: { prompt: 'rooftop', effort: 'medium', timeoutMs: 180000 },
    result: { provider: 'codex', failed: false, lastBuildLoadedClean: true, seconds: 7.5, generatedPlacements: 3,
      calls: 3, unreportedCalls: 0, inputTokens: 175, outputTokens: 40, cacheReadTokens: 80, cacheWriteTokens: 5,
      catalogPlacements: 2, passedStateAssertions: 1, estimatedUsd: 0.25, out: 'private' },
    gpu: 'NVIDIA A10, 570.1', adapter: 'nvidia ampere',
    probe: { mode: 'xvfb', hardware: true, vendor: 'nvidia', pixel: [51, 153, 255, 255] }
  }
  writeFileSync(state.version, runtime + '\n')
  function spawn(command, args, { env, input }) {
    if (input !== undefined) state.inputs.push(input)
    state.calls.push([command, ...args])
    let status = 0
    let stdout = ''
    let stderr = ''
    if (command === 'git') stdout = args[0] === 'rev-parse' ? state.head : state.dirty
    else if (command === 'nvidia-smi') stdout = state.gpu
    else if (args[0] === 'scripts/bench-assistant.mjs') {
      const live = args.includes('--live')
      status = live && state.result.failed ? 1 : 0
      stdout = JSON.stringify({ model: args[args.indexOf('--model') + 1], variant: state.head.slice(0, 12), runtime: args[args.indexOf('--runtime') + 1], ...state.plan,
        ...(live ? state.result : { dryRun: true, modelCalls: 0 }) })
    } else if (args[0].endsWith('/gpu-probe.mjs')) {
      expect(args.slice(1)).toEqual(['--display', ':99'])
      stdout = JSON.stringify(state.probe)
    } else if (command === 'fleet-chrome') {
      expect(args).toEqual(['start-muted'])
      expect(env.FLEET_CHROME_PORT).toBe('9322')
    } else if (args[0] === 'scripts/capture/capture.mjs') {
      expect(args.slice(4)).toEqual(['--keep', '--local-realm', '--cdp', '9322', '--chrome', '/bin/false', '--bevy', join(tmp, 'ext', 'dcl-one')])
      expect(existsSync(state.ready)).toBe(false)
      writeFileSync(join(args[3], 'ready.png'), 'render')
      stderr = '[capture] WebGPU adapter: ' + state.adapter
    } else if (command !== 'cp') throw new Error('Unexpected command')
    return { status, stdout, stderr }
  }
  state.run = (...args) => runWorker(args, { tmp, warm: tmp, spawn, stdin: () => state.relay })
  return state
}

it('reuses a profile across revisions only for the same prompt, model, engine and GPU settings', () => {
  const f = fixture()
  const profile = f.run('profile', revision, selected)
  expect(profile).toMatch(/^[a-f0-9]{64}$/)
  f.head = 'b'.repeat(40)
  expect(f.run('profile', f.head, selected)).toBe(profile)
  expect(f.run('profile', f.head, 'gpt-6-sol')).not.toBe(profile)
  for (const [key, value] of Object.entries(f.plan)) {
    f.plan[key] = key === 'timeoutMs' ? 90000 : 'different'
    expect(f.run('profile', f.head, selected)).not.toBe(profile)
    f.plan[key] = value
  }
  writeFileSync(f.version, '1.0.0')
  expect(f.run('profile', f.head, selected)).not.toBe(profile)
  writeFileSync(f.version, runtime)
  f.gpu = 'NVIDIA A10, 590.1'
  expect(f.run('profile', f.head, selected)).not.toBe(profile)
  expect(f.calls.flat()).not.toContain('--live')
})

it('boots a throwaway guest on a playable local parcel without contacting the main realm', async () => {
  const { url, entries } = localRealm('http://localhost:5173/?editor&editorAutomation')
  const params = new URL(url).searchParams
  expect(params.has('editor')).toBe(true)
  expect(params.has('editorAutomation')).toBe(true)
  expect(params.get('guest')).toBe('1')
  const realm = new URL(params.get('realm'))
  expect(realm.origin).toBe('http://localhost:5173')
  const cache = new Map(entries.map(e => [e.url, atob(e.body)]))
  const { entity } = JSON.parse(cache.get(realm.href + '__manifest'))
  const { projectId } = decodePreviewId(entity.id)
  expect(realm.pathname).toBe(`/preview/${projectId}/`)
  expect(entity.pointers).toContain(entity.metadata.scene.base)
  const { hash } = entity.content.find(c => c.file === entity.metadata.main)
  expect(decodePreviewId(hash)).toMatchObject({ projectId, file: entity.metadata.main })
  const scene = {}
  let sent = false
  const engine = { crdtSendToRenderer: () => { sent = true } }
  runInNewContext(cache.get(realm.href + 'content/contents/' + hash), {
    module: { exports: scene }, require: name => name === '~system/EngineApi' ? engine : undefined
  }, { timeout: 1000 })
  await scene.onStart()
  await scene.onUpdate(0)
  expect(sent).toBe(true)
  expect(() => localRealm('https://example.org/?editor')).toThrow(/loopback/)
})

it('replaces stale readiness only after a verified render on the display and a blank editor capture', () => {
  const f = fixture()
  const profile = f.run('profile', revision, selected)
  writeFileSync(f.ready, 'stale')
  f.probe.pixel[0] = 0
  expect(() => f.run('browser', revision, selected)).toThrow(/NVIDIA/)
  expect(existsSync(f.ready)).toBe(false)
  f.probe.pixel[0] = 51
  f.run('browser', revision, selected)
  expect(JSON.parse(readFileSync(f.ready, 'utf8'))).toEqual({ revision, runtime, profile })
  expect(f.calls.flat()).not.toContain('--live')
})

it('rejects a software editor adapter even when the separate probe passed', () => {
  const f = fixture()
  f.adapter = 'nvidia swiftshader'
  expect(() => f.run('browser', revision, selected)).toThrow(/NVIDIA/)
  expect(existsSync(f.ready)).toBe(false)
})

it('rejects mismatched or dirty checkouts and malformed runtimes before spending a turn', () => {
  const f = fixture()
  expect(() => f.run('trial', 'b'.repeat(40), runtime, selected)).toThrow(/checkout/)
  expect(() => f.run('trial', revision, 'bad\nversion', selected)).toThrow(/runtime/)
  f.dirty = ' M scripts/bench-assistant.mjs'
  expect(() => f.run('trial', revision, runtime, selected)).toThrow(/checkout/)
  expect(f.calls.flat()).not.toContain('--live')
})

it('runs exactly one paid command and returns only aggregate metrics, including failed turns', () => {
  const f = fixture()
  const trial = () => JSON.parse(f.run('trial', revision, runtime, selected))
  const clean = trial()
  expect(clean).toEqual({ model: selected, revision, seconds: 7.5, clean: true, generated: 3, catalog: 2, assertions: 1, tokens: 300 })
  expect(f.calls.filter(command => command.includes('--live'))).toEqual([[process.execPath, 'scripts/bench-assistant.mjs',
    '--case', 'rooftop-run', '--timeout', '180', '--model', selected, '--runtime', runtime, '--live', '--relay',
    '--frame', '/app.html', '--cdp', 'http://127.0.0.1:9322']])
  expect(f.inputs.map(input => JSON.parse(input))).toEqual([descriptor])
  f.result.failed = true
  expect(trial()).toEqual({ ...clean, clean: false })
  f.result.generatedPlacements = -1
  expect(trial).toThrow(/Invalid benchmark report/)
})

it('omits token totals when any call or usage bucket is unreported', () => {
  for (const patch of [{ calls: 0 }, { unreportedCalls: 1 }, { cacheReadTokens: undefined }, { inputTokens: -1 },
    { outputTokens: 2.5 }, { cacheWriteTokens: Number.MAX_SAFE_INTEGER }]) {
    const f = fixture()
    Object.assign(f.result, patch)
    expect(JSON.parse(f.run('trial', revision, runtime, selected))).not.toHaveProperty('tokens')
  }
})

it('refuses an implicit or unsupported model and an invalid relay before invoking the assistant', () => {
  const f = fixture()
  for (const model of [undefined, 'claude-opus-5-5', 'gpt-unknown', '--help']) {
    expect(() => f.run('profile', revision, model)).toThrow(/Codex model/)
    expect(() => f.run('trial', revision, runtime, model)).toThrow(/Codex model/)
  }
  for (const endpoint of ['https://example.org/responses', 'http://192.168.0.1:42/other',
    'http://127.0.0.1:42/responses', 'http://169.254.169.254:42/responses', 'http://198.51.100.3:42/responses']) {
    f.relay = JSON.stringify({ ...descriptor, endpoint })
    expect(() => f.run('trial', revision, runtime, selected)).toThrow(/relay/)
  }
  for (const relay of ['', '{}', JSON.stringify({ ...descriptor, ticket: 'bad' }), JSON.stringify({ ...descriptor, auth: 'extra' })]) {
    f.relay = relay
    expect(() => f.run('trial', revision, runtime, selected)).toThrow(/relay/)
  }
  expect(f.calls.flat()).not.toContain('--live')
})

it('rejects trial data for a different provider or model', () => {
  for (const patch of [{ model: 'gpt-6-sol' }, { provider: 'claude' }]) {
    const f = fixture()
    Object.assign(f.result, patch)
    expect(() => f.run('trial', revision, runtime, selected)).toThrow(/Unexpected benchmark result/)
  }
})
