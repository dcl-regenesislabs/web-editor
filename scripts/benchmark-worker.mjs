import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const port = '9322'
const benchmark = ['scripts/bench-assistant.mjs', '--case', 'rooftop-run', '--timeout', '180']
const software = /software|swiftshader|llvmpipe|lavapipe|warp/i

function trialWithSession(tmp, auth, invoke) {
  if (!auth) throw new Error('Trial needs a session path')
  // Pi locks a sibling path even on reads and may refresh the session.
  const dir = mkdtempSync(join(tmp, 'benchmark-session-'))
  try {
    chmodSync(dir, 0o700)
    const session = join(dir, '.auth.json')
    copyFileSync(auth, session)
    chmodSync(session, 0o600)
    return invoke('--live', '--frame', '/app.html', '--cdp', `http://127.0.0.1:${port}`, '--auth', session)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

function verifyGpu(report) {
  const { hardware, vendor, architecture, mode, pixel, isFallbackAdapter } = report
  if (hardware !== true || mode !== 'headless' || !/^nvidia$/i.test(vendor) || isFallbackAdapter
    || software.test(architecture) || !Array.isArray(pixel) || pixel.length !== 4
    || !pixel.every((v, i) => Number.isFinite(v) && Math.abs(v - [51, 153, 255, 255][i]) <= 2)) {
    throw new Error('No verified headless NVIDIA render')
  }
}

function metrics(report, revision) {
  const { model, seconds, failed, lastBuildLoadedClean, generatedPlacements: generated,
    catalogPlacements: catalog, passedStateAssertions: assertions } = report
  if (typeof model !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/.test(model)
    || !Number.isFinite(seconds) || seconds < 0 || typeof failed !== 'boolean'
    || ![true, false, null].includes(lastBuildLoadedClean)
    || ![generated, catalog, assertions].every(n => Number.isSafeInteger(n) && n >= 0)) {
    throw new Error('Invalid benchmark report')
  }
  return { model, revision, seconds, clean: !failed && lastBuildLoadedClean === true, generated, catalog, assertions }
}

export function runWorker(args, { tmp = '/tmp', warm = '/warm/dcl-one', spawn = spawnSync } = {}) {
  const [role, revision, suppliedRuntime, auth] = args
  const ready = join(tmp, 'benchmark-ready.json')
  if (role === 'browser') rmSync(ready, { force: true })
  if (!['profile', 'browser', 'trial'].includes(role) || args.length !== (role === 'trial' ? 4 : 2)) {
    throw new Error('Invalid worker arguments')
  }
  function run(command, argv, timeout = 15_000, env = process.env) {
    const result = spawn(command, argv, { encoding: 'utf8', timeout, killSignal: 'SIGKILL', env })
    if (result.error || result.status !== 0) throw new Error('Worker command failed')
    return result
  }
  if (!/^[0-9a-f]{40}$/.test(revision) || run('git', ['rev-parse', 'HEAD']).stdout.trim() !== revision
    || run('git', ['status', '--porcelain']).stdout) {
    throw new Error('Expected a clean checkout at the approved revision')
  }
  const runtime = suppliedRuntime ?? readFileSync(join(warm, '.engine-version'), 'utf8').trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9.+_-]{0,127}$/.test(runtime)) throw new Error('Invalid runtime version')
  const live = role === 'trial'
  const invoke = (...options) => spawn(process.execPath, [...benchmark, '--runtime', runtime, ...options], {
    encoding: 'utf8', timeout: live ? 300_000 : 15_000, killSignal: 'SIGKILL'
  })
  const result = live ? trialWithSession(tmp, auth, invoke) : invoke()
  // A failed turn can still yield a complete measurement. Never forward the private child output.
  const report = JSON.parse(result.stdout)
  if (result.error || (result.status !== 0 && !(live && result.status === 1 && report.failed === true))
    || report.runtime !== runtime || typeof report.variant !== 'string'
    || report.variant.length < 12 || !revision.startsWith(report.variant)) {
    throw new Error('Unexpected benchmark result')
  }
  if (live) return JSON.stringify(metrics(report, revision))

  const { prompt, model, effort, timeoutMs } = report
  const gpu = run('nvidia-smi', ['--query-gpu=name,driver_version', '--format=csv,noheader']).stdout.trim()
  if (report.dryRun !== true || report.modelCalls !== 0 || !prompt || !model || !effort || !timeoutMs || !gpu) {
    throw new Error('Missing benchmark settings')
  }
  const profile = createHash('sha256').update(JSON.stringify({
    methodology: 1, prompt, model, effort, timeoutMs, runtime, gpu
  })).digest('hex')
  if (role === 'profile') return profile

  verifyGpu(JSON.parse(run(process.execPath, ['/usr/local/share/fleet/gpu-probe.mjs'], 125_000).stdout))
  const engine = join(tmp, 'ext', 'dcl-one')
  mkdirSync(join(tmp, 'ext'), { recursive: true })
  mkdirSync(engine)
  run('cp', ['-a', warm + '/.', engine], 180_000)
  run('fleet-chrome', ['start-headless'], 70_000, { ...process.env, FLEET_CHROME_PORT: port })
  const dir = mkdtempSync(join(tmp, 'benchmark-'))
  const scenario = join(dir, 'blank.json')
  writeFileSync(scenario, JSON.stringify({ steps: [{ shot: 'ready' }] }))
  const { stderr } = run(process.execPath, ['scripts/capture/capture.mjs', scenario, '--out', dir,
    '--keep', '--cdp', port, '--chrome', '/bin/false', '--bevy', engine], 360_000)
  const adapters = stderr.split('\n').filter(line => line.startsWith('[capture] WebGPU adapter:'))
  if (!adapters.length || adapters.some(line => !/adapter: nvidia\b/i.test(line) || software.test(line))
    || !statSync(join(dir, 'ready.png')).size) {
    throw new Error('Editor did not render on NVIDIA')
  }
  const marker = join(dir, 'ready.json')
  writeFileSync(marker, JSON.stringify({ revision, runtime, profile }))
  renameSync(marker, ready)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const output = runWorker(process.argv.slice(2))
    if (output !== undefined) console.log(output)
    else setInterval(() => {}, 60_000)
  } catch {
    console.error('Benchmark worker failed')
    process.exitCode = 1
  }
}
