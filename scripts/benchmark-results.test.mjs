import assert from 'node:assert/strict'
import { it } from 'vitest'
import { dispatch, lookup, report } from './benchmark-results.mjs'

const repo = 'example/editor'
const repository = { full_name: repo }
const sender = { id: 264466120 }
const base = 'a'.repeat(40)
const head = 'b'.repeat(40)
const profile = 'c'.repeat(64)
const request = 'e'.repeat(64)
const name = `editor-baseline-v1-${base}-${profile}`
const baseline = { model: 'trial-model', revision: base, seconds: 23.8, clean: true, generated: 2, catalog: 4, assertions: 3, tokens: 1000 }
const candidate = { ...baseline, revision: head, seconds: 17, clean: false, assertions: 0 }
const data = { pr: 42, base, head, profile, candidate, baseline, request }
const cached = { ...data, baseline: null }
const event = { action: 'editor-benchmark-results', sender, repository, client_payload: data }

it('rejects unexpected senders, extra fields, invalid metrics and mismatched revisions before publication', () => {
  assert.equal(dispatch(event, repo), data)
  assert.throws(() => dispatch({ ...event, sender: { id: 1 } }, repo), /sender/)
  assert.throws(() => dispatch(event, 'example/fork'), /repository/)
  for (const patch of [
    { logs: 'hidden' }, { profile: 'bad' }, { pr: '42' }, { base: 'abc' }, { head: base }, { baseline: candidate },
    { request: null }, { request: request.toUpperCase() }, { request: request.slice(1) }, { request: request + '\nready=other' },
    ...[{ model: '@mention' }, { model: 'other' }, { cost: 0 }, { clean: 1 }, { generated: -1 },
      { tokens: 0 }, { tokens: 3.5 }, { tokens: '100' }, { tokens: Number.MAX_SAFE_INTEGER + 1 },
      { catalog: 1.5 }, { assertions: null }, { seconds: Infinity }].map(fields => ({ candidate: { ...candidate, ...fields } }))
  ]) {
    assert.throws(() => dispatch({ ...event, client_payload: { ...data, ...patch } }, repo), /Invalid/)
  }
})

it('selects an unexpired artifact by immutable ID and checks its source run even on a matching name', async () => {
  const source = { id: 35, head_branch: 'main', head_sha: 'd'.repeat(40) }
  const artifact = { id: 123, name, expired: false, workflow_run: source }
  const trusted = {
    ...source, path: '.github/workflows/benchmark-results.yml', event: 'repository_dispatch', conclusion: 'success',
    actor: sender, triggering_actor: sender, repository, head_repository: repository
  }
  const find = run => lookup(cached, repo, path => {
    if (path === `/actions/artifacts?name=${name}&per_page=100`) {
      return { artifacts: [{ ...artifact, id: 1, expired: true }, { ...artifact, id: 2, name: 'other' }, artifact] }
    }
    assert.equal(path, '/actions/runs/35')
    return run
  })
  assert.deepEqual(await find(trusted), { artifact: 123, run: 35 })
  for (const patch of [
    { event: 'pull_request' }, { actor: { id: 1 } }, { triggering_actor: { id: 1 } }, { head_repository: { full_name: 'fork' } },
    { path: 'other.yml' }, { conclusion: 'failure' }, { head_branch: 'feature' }, { head_sha: head }, { repository: null }
  ]) {
    await assert.rejects(find({ ...trusted, ...patch }), /No trusted baseline/)
  }
})

const current = { state: 'open', draft: false, base: { ref: 'main', repo: repository, sha: base }, head: { sha: head, repo: repository } }

function github(pr = current, comments = []) {
  const writes = []
  function api(path, method, payload) {
    if (path === '/pulls/42') return pr
    if (path === '/issues/42/comments?per_page=100&page=1') return comments
    writes.push({ method, path, ...payload })
  }
  return { api, writes }
}

it('updates the same bot comment with fresh PR measurements when the same commit is reviewed again', async () => {
  const first = github()
  const { body, upload, outcome } = await report(data, repo, first.api)
  assert.deepEqual(outcome, { name: `editor-hold-v1-${request}`, file: data })
  assert.match(body, /PR trial or build failed/)
  assert.deepEqual(upload, { name, file: { profile, baseline } })
  assert.deepEqual(first.writes, [{ method: 'POST', path: '/issues/42/comments', body }])
  assert.match(body, /rooftop-run/)
  assert.match(body, /aaaaaaaaaaaa.*bbbbbbbbbbbb/)
  assert.match(body, /23\.8 \| 17/)
  assert.match(body, /Yes \| No/)
  const next = github(current, [
    { user: { login: 'other' }, id: 1, body },
    { user: { login: 'github-actions[bot]' }, id: 2, body: 'unrelated' },
    { user: { login: 'github-actions[bot]' }, id: 3, body }
  ])
  const rerun = { ...cached, request: 'f'.repeat(64), candidate: { ...candidate, seconds: 11.3, clean: true, assertions: 5 } }
  const update = await report(rerun, repo, next.api, upload.file)
  assert.equal(update.upload, null)
  assert.deepEqual(update.outcome, { name: `editor-ready-v1-${rerun.request}`, file: { ...rerun, baseline } })
  assert.equal(next.writes.length, 1)
  const [edited] = next.writes
  assert.equal(edited.method, 'PATCH')
  assert.equal(edited.path, '/issues/comments/3')
  assert.match(edited.body, /cached/)
  assert.match(edited.body, /23\.8 \| 11\.3/)
  assert.match(edited.body, /Yes \| Yes/)
  assert.match(edited.body, /Passed assertions \| 3 \| 5/)
})

const boundary = { ...data, baseline: { ...baseline, seconds: 100 },
  candidate: { ...candidate, clean: true, assertions: 1, seconds: 110, tokens: 1100 } }

it('passes at exactly 10% more time and tokens but reports either regression without a readiness artifact', async () => {
  const pass = await report(boundary, repo, github().api)
  assert.equal(pass.outcome.name, `editor-ready-v1-${request}`)
  assert.match(pass.body, /Benchmark pass/)
  assert.match(pass.body, /Total tokens \| 1000 \| 1100/)
  for (const [change, reason] of [
    [{ seconds: 110.001 }, /10% longer/],
    [{ tokens: 1101 }, /10% more tokens/],
    [{ assertions: 0 }, /PR passed no state assertions/],
    [{ seconds: 0 }, /180-second/]
  ]) {
    const { api, writes } = github()
    const result = await report({ ...boundary, candidate: { ...boundary.candidate, ...change } }, repo, api)
    assert.equal(result.outcome.name, `editor-hold-v1-${request}`)
    assert.match(writes[0].body, reason)
    assert.ok(result.upload)
  }
})

it('keeps incomplete main results out of the cache and holds comparisons without complete usage or a review ID', async () => {
  for (const change of [{ clean: false }, { assertions: 0 }, { seconds: 181 }]) {
    const result = await report({ ...boundary, baseline: { ...boundary.baseline, ...change } }, repo, github().api)
    assert.equal(result.outcome.name, `editor-hold-v1-${request}`)
    assert.equal(result.upload, null)
  }
  for (const missing of ['request', 'baseline', 'candidate']) {
    const legacy = structuredClone(boundary)
    if (missing === 'request') delete legacy.request
    else delete legacy[missing].tokens
    const valid = dispatch({ ...event, client_payload: legacy }, repo)
    const result = await report(valid, repo, github().api)
    if (missing === 'request') assert.equal(result.outcome, null)
    else assert.equal(result.outcome.name, `editor-hold-v1-${request}`)
    assert.match(result.body, missing === 'request' ? /Missing review request ID/ : /token usage is unavailable/)
  }
})

it('reports the measurement but withholds readiness on a draft or a moved main, even with a matching cache', async () => {
  for (const pr of [{ ...current, draft: true }, { ...current, base: { ...current.base, sha: 'd'.repeat(40) } }]) {
    const { api, writes } = github(pr)
    const result = await report({ ...boundary, baseline: null }, repo, api, { profile, baseline: boundary.baseline })
    assert.deepEqual(result.outcome, { name: `editor-hold-v1-${request}`, file: boundary })
    assert.match(writes[0].body, /Benchmark hold/)
  }
})

it('leaves previous comments untouched on a stale PR or an incompatible cache', async () => {
  for (const patch of [
    { state: 'closed' }, { head: { sha: base, repo: repository } }, { head: { sha: head, repo: { full_name: 'fork' } } },
    { base: { ref: 'release', repo: repository } }
  ]) {
    const { api, writes } = github({ ...current, ...patch })
    await assert.rejects(report(boundary, repo, api), /stale/)
    assert.deepEqual(writes, [])
  }
  for (const file of [
    { profile: 'other', baseline }, { profile, baseline: candidate }, { profile, baseline: { ...baseline, clean: false } },
    { profile, baseline: { ...baseline, model: 'other' } }, { profile, baseline, logs: 'hidden' }
  ]) {
    await assert.rejects(report(cached, repo, assert.fail, file), /Invalid cached/)
  }
})
