import assert from 'node:assert/strict'
import { it } from 'vitest'
import { dispatch, lookup, report } from './benchmark-results.mjs'

const repo = 'example/editor'
const repository = { full_name: repo }
const sender = { id: 264466120 }
const base = 'a'.repeat(40)
const head = 'b'.repeat(40)
const profile = 'c'.repeat(64)
const name = `editor-baseline-v1-${base}-${profile}`
const baseline = { model: 'trial-model', revision: base, seconds: 23.8, clean: true, generated: 2, catalog: 4, assertions: 3 }
const candidate = { ...baseline, revision: head, seconds: 17, clean: false, assertions: 0 }
const data = { pr: 42, base, head, profile, candidate, baseline }
const cached = { ...data, baseline: null }
const event = { action: 'editor-benchmark-results', sender, repository, client_payload: data }

it('rejects unexpected senders, extra fields, invalid metrics and mismatched revisions before publication', () => {
  assert.equal(dispatch(event, repo), data)
  assert.throws(() => dispatch({ ...event, sender: { id: 1 } }, repo), /sender/)
  assert.throws(() => dispatch(event, 'example/fork'), /repository/)
  for (const patch of [
    { logs: 'hidden' }, { profile: 'bad' }, { pr: '42' }, { base: 'abc' }, { head: base }, { baseline: candidate },
    ...[{ model: '@mention' }, { model: 'other' }, { cost: 0 }, { clean: 1 }, { generated: -1 },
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

const current = { state: 'open', base: { ref: 'main', repo: repository }, head: { sha: head, repo: repository } }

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
  const { body, upload } = await report(data, repo, first.api)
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
  const rerun = { ...cached, candidate: { ...candidate, seconds: 11.3, clean: true, assertions: 5 } }
  const update = await report(rerun, repo, next.api, upload.file)
  assert.equal(update.upload, null)
  assert.equal(next.writes.length, 1)
  const [edited] = next.writes
  assert.equal(edited.method, 'PATCH')
  assert.equal(edited.path, '/issues/comments/3')
  assert.match(edited.body, /cached/)
  assert.match(edited.body, /23\.8 \| 11\.3/)
  assert.match(edited.body, /Yes \| Yes/)
  assert.match(edited.body, /Passed assertions \| 3 \| 5/)
})

it('excludes a failed main trial from the cache', async () => {
  const failed = await report({ ...data, baseline: { ...baseline, clean: false } }, repo, github().api)
  assert.equal(failed.upload, null)
})

it('leaves previous comments untouched on a stale PR or an incompatible cache', async () => {
  for (const patch of [
    { state: 'closed' }, { head: { sha: base, repo: repository } }, { head: { sha: head, repo: { full_name: 'fork' } } },
    { base: { ref: 'release', repo: repository } }
  ]) {
    const { api, writes } = github({ ...current, ...patch })
    await assert.rejects(report(data, repo, api), /stale/)
    assert.deepEqual(writes, [])
  }
  for (const file of [
    { profile: 'other', baseline }, { profile, baseline: candidate }, { profile, baseline: { ...baseline, clean: false } },
    { profile, baseline: { ...baseline, model: 'other' } }, { profile, baseline, logs: 'hidden' }
  ]) {
    await assert.rejects(report(cached, repo, assert.fail, file), /Invalid cached/)
  }
})
