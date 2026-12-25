import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { runWorker } from './benchmark-worker.mjs'

const revision = 'a'.repeat(40)
const runtime = '0.1.0-commit-abc'

function fixture() {
  const tmp = mkdtempSync(join(tmpdir(), 'benchmark-worker-'))
  onTestFinished(() => rmSync(tmp, { recursive: true, force: true }))
  const state = {
    head: revision, dirty: '', ready: join(tmp, 'benchmark-ready.json'), calls: [],
    version: join(tmp, '.engine-version'), session: join(tmp, 'placeholder'),
    plan: { model: 'trial-model', prompt: 'rooftop', effort: 'medium', timeoutMs: 180000 },
    result: { failed: false, lastBuildLoadedClean: true, seconds: 7.5, generatedPlacements: 3,
      catalogPlacements: 2, passedStateAssertions: 1, estimatedUsd: 0.25, out: 'private' },
    gpu: 'NVIDIA A10, 570.1', adapter: 'nvidia ampere',
    probe: { mode: 'headless', hardware: true, vendor: 'nvidia', pixel: [51, 153, 255, 255] }
  }
  writeFileSync(state.version, runtime + '\n')
  writeFileSync(state.session, 'placeholder', { mode: 0o400 })
  function spawn(command, args, { env }) {
    state.calls.push([command, ...args])
    let status = 0
    let stdout = ''
    let stderr = ''
    if (command === 'git') stdout = args[0] === 'rev-parse' ? state.head : state.dirty
    else if (command === 'nvidia-smi') stdout = state.gpu
    else if (args[0] === 'scripts/bench-assistant.mjs') {
      const live = args.includes('--live')
      if (live) state.onTrial?.(args[args.indexOf('--auth') + 1])
      status = live && state.result.failed ? 1 : 0
      stdout = JSON.stringify({ variant: state.head.slice(0, 12), runtime: args[args.indexOf('--runtime') + 1], ...state.plan,
        ...(live ? state.result : { dryRun: true, modelCalls: 0 }) })
    } else if (args[0].endsWith('/gpu-probe.mjs')) stdout = JSON.stringify(state.probe)
    else if (command === 'fleet-chrome') {
      expect(args).toEqual(['start-headless'])
      expect(env.FLEET_CHROME_PORT).toBe('9322')
    } else if (args[0] === 'scripts/capture/capture.mjs') {
      expect(args.slice(4)).toEqual(['--keep', '--cdp', '9322', '--chrome', '/bin/false', '--bevy', join(tmp, 'ext', 'dcl-one')])
      expect(existsSync(state.ready)).toBe(false)
      writeFileSync(join(args[3], 'ready.png'), 'render')
      stderr = '[capture] WebGPU adapter: ' + state.adapter
    } else if (command !== 'cp') throw new Error('Unexpected command')
    return { status, stdout, stderr }
  }
  state.run = (...args) => runWorker(args, { tmp, warm: tmp, spawn })
  return state
}

it('reuses a profile across revisions only for the same prompt, model, engine and GPU settings', () => {
  const f = fixture()
  const profile = f.run('profile', revision)
  expect(profile).toMatch(/^[a-f0-9]{64}$/)
  f.head = 'b'.repeat(40)
  expect(f.run('profile', f.head)).toBe(profile)
  for (const [key, value] of Object.entries(f.plan)) {
    f.plan[key] = key === 'timeoutMs' ? 90000 : 'different'
    expect(f.run('profile', f.head)).not.toBe(profile)
    f.plan[key] = value
  }
  writeFileSync(f.version, '1.0.0')
  expect(f.run('profile', f.head)).not.toBe(profile)
  writeFileSync(f.version, runtime)
  f.gpu = 'NVIDIA A10, 590.1'
  expect(f.run('profile', f.head)).not.toBe(profile)
  expect(f.calls.flat()).not.toContain('--live')
})

it('replaces stale readiness only after a verified headless render and a blank editor capture', () => {
  const f = fixture()
  const profile = f.run('profile', revision)
  writeFileSync(f.ready, 'stale')
  f.probe.pixel[0] = 0
  expect(() => f.run('browser', revision)).toThrow(/NVIDIA/)
  expect(existsSync(f.ready)).toBe(false)
  f.probe.pixel[0] = 51
  f.run('browser', revision)
  expect(JSON.parse(readFileSync(f.ready, 'utf8'))).toEqual({ revision, runtime, profile })
  expect(f.calls.flat()).not.toContain('--live')
})

it('rejects a software editor adapter even when the separate probe passed', () => {
  const f = fixture()
  f.adapter = 'nvidia swiftshader'
  expect(() => f.run('browser', revision)).toThrow(/NVIDIA/)
  expect(existsSync(f.ready)).toBe(false)
})

it('rejects mismatched or dirty checkouts and malformed runtimes before spending a turn', () => {
  const f = fixture()
  expect(() => f.run('trial', 'b'.repeat(40), runtime, '/session')).toThrow(/checkout/)
  expect(() => f.run('trial', revision, 'bad\nversion', '/session')).toThrow(/runtime/)
  f.dirty = ' M scripts/bench-assistant.mjs'
  expect(() => f.run('trial', revision, runtime, '/session')).toThrow(/checkout/)
  expect(f.calls.flat()).not.toContain('--live')
})

it('runs exactly one paid command and returns only aggregate metrics, including failed turns', () => {
  const f = fixture()
  const trial = () => JSON.parse(f.run('trial', revision, runtime, f.session))
  const clean = trial()
  expect(clean).toEqual({ model: 'trial-model', revision, seconds: 7.5, clean: true, generated: 3, catalog: 2, assertions: 1 })
  expect(f.calls.filter(command => command.includes('--live'))).toEqual([[process.execPath, 'scripts/bench-assistant.mjs',
    '--case', 'rooftop-run', '--timeout', '180', '--runtime', runtime, '--live', '--frame', '/app.html',
    '--cdp', 'http://127.0.0.1:9322', '--auth', expect.any(String)]])
  f.result.failed = true
  expect(trial()).toEqual({ ...clean, clean: false })
  f.result.generatedPlacements = -1
  expect(trial).toThrow(/Invalid benchmark report/)
})

it('gives Pi a private writable session and removes its lock directory even when the runner throws', () => {
  const f = fixture()
  for (const fail of [false, true]) {
    let dir
    f.onTrial = path => {
      dir = dirname(path)
      expect(path).not.toBe(f.session)
      expect(statSync(path).size).toBe('placeholder'.length)
      if (process.platform !== 'win32') {
        expect(statSync(dir).mode & 0o777).toBe(0o700)
        expect(statSync(path).mode & 0o777).toBe(0o600)
      }
      mkdirSync(path + '.lock')
      writeFileSync(path, 'updated')
      if (fail) throw new Error('Trial crashed')
    }
    const trial = () => f.run('trial', revision, runtime, f.session)
    if (fail) expect(trial).toThrow(/Trial crashed/)
    else trial()
    expect(dir).toBeDefined()
    expect(existsSync(dir)).toBe(false)
    expect(statSync(f.session).size).toBe('placeholder'.length)
  }
})
