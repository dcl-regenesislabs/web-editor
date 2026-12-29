import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'

function run(...args) {
  return spawnSync(process.execPath, ['scripts/bench-assistant.mjs', ...args], { encoding: 'utf8' })
}

it('previews the fixed prompt without needing a browser or a session', () => {
  const result = run('--case', 'obstacle-race', '--model', 'trial-model', '--timeout', '42')
  expect(result.status, result.stderr).toBe(0)
  expect(JSON.parse(result.stdout)).toMatchObject({
    dryRun: true, modelCalls: 0, model: 'trial-model', timeoutMs: 42000, prompt: expect.stringContaining('obstacle race')
  })
})

it('keeps the local session and automated Codex relay paths mutually exclusive', () => {
  const conflict = run('--relay', '--live', '--auth', 'fake-session', '--model', 'gpt-6-astra')
  expect(conflict.status).toBe(1)
  expect(conflict.stderr).toContain('cannot accept --auth')
  const missingModel = run('--relay', '--live')
  expect(missingModel.status).toBe(1)
  expect(missingModel.stderr).toContain('supported Codex model')
})

it('keeps a failed trial and missing cost visible when comparing the same prompt', () => {
  const dir = mkdtempSync(join(tmpdir(), 'assistant-bench-'))
  const save = (variant, turn) => {
    const path = join(dir, variant)
    mkdirSync(path)
    writeFileSync(join(path, 'turn.json'), JSON.stringify({ kind: 'game', prompt: 'race', variant, tools: [], ...turn }))
    return path
  }
  try {
    const base = save('before', {
      model: 'a', totalMs: 12000, placements: [{ source: 'generated' }], usage: { cost: 0.03 },
      tools: [{ name: 'build', startedMs: 2000, durationMs: 500, result: { ok: true } }]
    })
    const after = save('after', {
      model: 'b', totalMs: 7000, placements: [{ source: 'catalog' }], usage: { unreported: 1, cost: 0 },
      failure: 'timed out', tools: [{ name: 'build', result: { ok: false } }]
    })
    const reviewer = { playability: 12, looks: 6, feel: 4 }
    const score = (folder, second, hardFailures) => writeFileSync(join(folder, 'scores.json'),
      JSON.stringify({ reviewers: [reviewer, second], hardFailures }))
    score(base, { playability: 15, looks: 7, feel: 5 }, 0)
    const result = run('--compare', base, after)
    expect(result.status, result.stderr).toBe(0)
    const comparison = JSON.parse(result.stdout)
    expect(comparison).toMatchObject({
      base: { lastBuildLoadedClean: true, firstCleanBuildSeconds: 2.5, estimatedUsd: 0.03, playability: 13.5 },
      candidate: { failed: true, lastBuildLoadedClean: false, estimatedUsd: null },
      changedSettings: ['model'], candidateMinusBase: { seconds: -5, generatedPlacements: -1, catalogPlacements: 1 }
    })
    expect(comparison.candidateMinusBase).not.toHaveProperty('estimatedUsd')
    expect(comparison.candidateMinusBase).not.toHaveProperty('playability')
    score(after, { playability: 13, looks: 8, feel: 2 }, 1)
    expect(JSON.parse(run('--compare', base, after).stdout).candidateMinusBase).toMatchObject({
      playability: -1, looks: 0.5, feel: -1.5, hardFailures: 1
    })
    score(after, { ...reviewer, looks: 9 }, 0)
    expect(run('--compare', base, after).stderr).toContain('looks integers from 0 to 8')
    expect(run('--compare', base, save('other', { prompt: 'kitchen' })).stderr).toContain('identical prompts')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
