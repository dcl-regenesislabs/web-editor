import { execFileSync, spawnSync } from 'node:child_process'
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { ASSISTANT_EFFORT, ASSISTANT_MODEL } from '../packages/contract/src/assistant.ts'
import { summarize } from '../packages/web/validate/game-report.mjs'
import { codexModel, readRelay } from './benchmark-input.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  case: { type: 'string' }, model: { type: 'string' }, runtime: { type: 'string' },
  timeout: { type: 'string' }, cdp: { type: 'string' }, frame: { type: 'string' }, auth: { type: 'string' },
  live: { type: 'boolean' }, relay: { type: 'boolean' }, compare: { type: 'boolean' }, help: { type: 'boolean' }
} })
const docs = readFileSync(new URL('../docs/ASSISTANT-BENCHMARK.md', import.meta.url), 'utf8')
const prompts = new Map([...docs.matchAll(/^\| ([\w-]+) \| `([^`]+)` \|/gm)].map(([, name, prompt]) => [name, prompt]))
const print = value => console.log(JSON.stringify(value, null, 2))

function scores(folder) {
  const file = path.join(folder, 'scores.json')
  if (!existsSync(file)) return {}
  const { reviewers, hardFailures } = JSON.parse(readFileSync(file, 'utf8')) ?? {}
  if (!Array.isArray(reviewers) || reviewers.length !== 2 || !Number.isSafeInteger(hardFailures) || hardFailures < 0) {
    throw new Error(`${file} needs two reviewers and a non-negative integer hardFailures count.`)
  }
  const result = { hardFailures }
  for (const [key, max] of Object.entries({ playability: 16, looks: 8, feel: 6 })) {
    const pair = reviewers.map(row => row?.[key])
    if (!pair.every(n => Number.isInteger(n) && n >= 0 && n <= max)) throw new Error(`${file} needs ${key} integers from 0 to ${max}.`)
    result[key] = (pair[0] + pair[1]) / 2
  }
  return result
}

function report(folder) {
  const turn = JSON.parse(readFileSync(path.join(folder, 'turn.json'), 'utf8'))
  const run = summarize(turn, folder)
  const { usage, variant, provider, model, effort, runtime, timeoutMs } = turn
  const { seconds, counts } = run
  return {
    prompt: turn.prompt, variant, provider, model, responseModel: usage?.responseModel, effort, runtime, timeoutMs,
    failed: run.assistantFailure !== null, lastBuildLoadedClean: run.lastBuildLoadedClean,
    seconds: seconds.total, firstCleanBuildSeconds: seconds.firstCleanBuild, firstModelSeconds: seconds.firstModel,
    builds: counts.builds, toolErrors: counts.toolErrors, failedStepRuns: counts.failedStepRuns,
    passedStateAssertions: counts.passedStateAssertions, mobileChecks: counts.mobileLayoutChecks,
    passedMobileChecks: counts.passedMobileLayoutChecks,
    generatedPlacements: counts.generatedPlacements, catalogPlacements: counts.catalogPlacements,
    calls: usage?.calls, inputTokens: usage?.tokens?.input, outputTokens: usage?.tokens?.output,
    cacheReadTokens: usage?.tokens?.cacheRead, cacheWriteTokens: usage?.tokens?.cacheWrite,
    unreportedCalls: usage?.unreported, estimatedUsd: usage?.unreported ? null : usage?.cost ?? null
  }
}

function compare() {
  if (positionals.length !== 2 || Object.keys(values).length !== 1) throw new Error('Use --compare BASE_DIR CANDIDATE_DIR alone.')
  const [base, candidate] = positionals.map(folder => ({ ...report(folder), ...scores(folder) }))
  if (!base.prompt || candidate.prompt !== base.prompt) throw new Error('Compare runs with identical prompts.')
  const changedSettings = ['provider', 'model', 'responseModel', 'effort', 'runtime', 'timeoutMs'].filter(key => base[key] !== candidate[key])
  const delta = {}
  for (const [key, value] of Object.entries(candidate)) {
    if (key !== 'timeoutMs' && Number.isFinite(value) && Number.isFinite(base[key])) {
      delta[key] = Number((value - base[key]).toFixed(6))
    }
  }
  print({ base, candidate, changedSettings, candidateMinusBase: delta })
}

function trial() {
  const name = values.case ?? 'rooftop-run'
  const prompt = prompts.get(name)
  if (!prompt || positionals.length) throw new Error(`Use --case with one of ${[...prompts.keys()].join(', ')}.`)
  const timeoutMs = Number(values.timeout ?? 1200) * 1000
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 3600000) throw new Error('Use a timeout of 1 to 3600 seconds.')
  const variant = execFileSync('git', ['describe', '--always', '--abbrev=12', '--dirty', '--exclude=*'], { encoding: 'utf8' }).trim()
  if (values.relay && (!values.live || values.auth !== undefined)) throw new Error('Relay trials require --live and cannot accept --auth.')
  const model = values.relay ? codexModel(values.model) : values.model ?? ASSISTANT_MODEL
  const plan = { kind: 'game', variant, prompt, model, effort: ASSISTANT_EFFORT, runtime: values.runtime, timeoutMs }
  if (!values.live) return print({ dryRun: true, modelCalls: 0, ...plan })
  if ((!values.auth && !values.relay) || !values.cdp || !values.frame || !values.runtime) throw new Error('Live runs require a session or relay, --cdp, --frame and --runtime.')
  const login = values.relay ? { relay: readRelay(readFileSync(0, 'utf8')) } : { auth: values.auth }
  const endpoint = new URL(values.cdp)
  if (endpoint.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(endpoint.hostname)) throw new Error('Use a local HTTP browser CDP endpoint.')
  const root = path.join('.data', 'bench')
  mkdirSync(root, { recursive: true, mode: 0o700 })
  const out = mkdtempSync(path.join(root, `${name}-${variant}-`))
  const log = openSync(path.join(out, 'runner.log'), 'wx', 0o600)
  console.error(`Running one live assistant turn. Private output in ${out}`)
  const run = spawnSync(process.execPath, ['packages/web/validate/model-agent-turn.ts', '-'], {
    input: JSON.stringify({ ...plan, ...login, cdp: values.cdp, frame: values.frame, out }),
    stdio: ['pipe', log, log], timeout: timeoutMs + 90000
  })
  closeSync(log)
  if (run.error) throw run.error
  if (!existsSync(path.join(out, 'turn.json'))) throw new Error(`No turn recorded. Check ${out}/runner.log.`)
  print({ out, ...report(out) })
  process.exitCode = run.status ?? 1
}

if (values.help) {
  console.log(`npm run bench:assistant -- [--case NAME] [--model ID] [--timeout SECONDS]
    [--live --auth SESSION_PATH --cdp LOCAL_URL --frame URL_FRAGMENT --runtime BUILD_ID]
  Preview by default. --live sends one billable turn to the assistant and edits the open scene.
  Cases: ${[...prompts.keys()].join(', ')}
npm run bench:assistant -- --compare BASE_DIR CANDIDATE_DIR`)
} else if (values.compare) compare()
else trial()
