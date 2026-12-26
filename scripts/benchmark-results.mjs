import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const sender = 264466120
const marker = '<!-- editor-benchmark-results:v1 -->'
const positiveId = n => Number.isSafeInteger(n) && n > 0
const commit = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value)
const artifactName = ({ base, profile }) => `editor-baseline-v1-${base}-${profile}`

function exact(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key))
}

function metrics(row, revision) {
  return exact(row, ['model', 'revision', 'seconds', 'clean', 'generated', 'catalog', 'assertions']) &&
    row.revision === revision && typeof row.model === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/.test(row.model) &&
    Number.isFinite(row.seconds) && row.seconds >= 0 && typeof row.clean === 'boolean' &&
    [row.generated, row.catalog, row.assertions].every(n => Number.isSafeInteger(n) && n >= 0)
}

export function dispatch(event, repo) {
  const data = event.client_payload
  if (event.action !== 'editor-benchmark-results' || event.sender?.id !== sender || event.repository?.full_name !== repo) {
    throw new Error('Unexpected benchmark sender or repository.')
  }
  if (!exact(data, ['pr', 'head', 'base', 'profile', 'baseline', 'candidate']) ||
      !positiveId(data.pr) || !commit(data.head) || !commit(data.base) ||
      typeof data.profile !== 'string' || !/^[a-f0-9]{64}$/.test(data.profile) ||
      !metrics(data.candidate, data.head) || (data.baseline !== null &&
        (!metrics(data.baseline, data.base) || data.baseline.model !== data.candidate.model))) {
    throw new Error('Invalid benchmark results or mismatched models.')
  }
  return data
}

export async function lookup(data, repo, api) {
  const name = artifactName(data)
  const { artifacts } = await api(`/actions/artifacts?name=${name}&per_page=100`)
  for (const artifact of artifacts) {
    const source = artifact.workflow_run
    if (artifact.name !== name || artifact.expired !== false || !positiveId(artifact.id) ||
        source?.head_branch !== 'main' || !positiveId(source.id) || !commit(source.head_sha)) continue
    const run = await api(`/actions/runs/${source.id}`)
    if (run.id === source.id && run.event === 'repository_dispatch' && run.conclusion === 'success' &&
        run.path === '.github/workflows/benchmark-results.yml' && run.actor?.id === sender &&
        (!run.triggering_actor || run.triggering_actor.id === sender) &&
        run.repository?.full_name === repo && run.head_repository?.full_name === repo &&
        run.head_branch === 'main' && run.head_sha === source.head_sha) {
      return { artifact: artifact.id, run: run.id }
    }
  }
  throw new Error('No trusted baseline found. Re-request review from regenesis-claw to refresh main.')
}

function comparison(data, cached) {
  const { base, head, candidate, profile } = data
  if (!data.baseline && (!exact(cached, ['profile', 'baseline']) || cached.profile !== profile ||
      !metrics(cached.baseline, base) || !cached.baseline.clean || cached.baseline.model !== candidate.model)) {
    throw new Error('Invalid cached baseline. Check the main artifact before re-requesting review from regenesis-claw.')
  }
  const baseline = data.baseline ?? cached.baseline
  const source = data.baseline ? (baseline.clean ? 'fresh' : 'failed, excluded from cache') : 'cached'
  const clean = row => row.clean ? 'Yes' : 'No'
  return [
    marker,
    '### Assistant benchmark · rooftop-run',
    '',
    `Model \`${candidate.model}\` · Main run ${source}`,
    '',
    `| Metric | main \`${base.slice(0, 12)}\` | PR \`${head.slice(0, 12)}\` |`,
    '| --- | ---: | ---: |',
    `| Time (s) | ${baseline.seconds} | ${candidate.seconds} |`,
    `| Turn succeeded and last build loaded cleanly | ${clean(baseline)} | ${clean(candidate)} |`,
    `| Generated placements | ${baseline.generated} | ${candidate.generated} |`,
    `| Catalog placements | ${baseline.catalog} | ${candidate.catalog} |`,
    `| Passed assertions | ${baseline.assertions} | ${candidate.assertions} |`
  ].join('\n')
}

export async function report(data, repo, api, cached) {
  const body = comparison(data, cached)
  const comments = `/issues/${data.pr}/comments`
  let existing
  for (let page = 1; !existing; page++) {
    const entries = await api(`${comments}?per_page=100&page=${page}`)
    existing = entries.find(c => c.user?.login === 'github-actions[bot]' && c.body?.startsWith(marker))
    if (entries.length < 100) break
  }
  const pr = await api(`/pulls/${data.pr}`)
  if (pr.state !== 'open' || pr.base?.ref !== 'main' || pr.base.repo?.full_name !== repo ||
      pr.head?.repo?.full_name !== repo || pr.head.sha !== data.head) {
    throw new Error('PR closed or changed. Skipping stale benchmark results.')
  }
  if (existing) await api(`/issues/comments/${existing.id}`, 'PATCH', { body })
  else await api(comments, 'POST', { body })
  const upload = data.baseline?.clean
    ? { name: artifactName(data), file: { profile: data.profile, baseline: data.baseline } }
    : null
  return { body, upload }
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw new Error('Missing or malformed benchmark data.')
  }
}

if (import.meta.main) {
  const { GITHUB_REPOSITORY: repo, GITHUB_EVENT_PATH, GH_TOKEN, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY, RUNNER_TEMP } = process.env
  const data = dispatch(readJson(GITHUB_EVENT_PATH), repo)
  const api = async (path, method = 'GET', body) => {
    const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method, headers: { Authorization: `Bearer ${GH_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
    if (!response.ok) throw new Error(`Benchmark GitHub request failed (HTTP ${response.status}).`)
    return response.json()
  }
  if (process.argv[2] === 'lookup') {
    const { artifact, run } = await lookup(data, repo, api)
    appendFileSync(GITHUB_OUTPUT, `artifact=${artifact}\nrun=${run}\n`)
  } else if (process.argv[2] === 'report') {
    const cached = data.baseline === null ? readJson(join(RUNNER_TEMP, 'benchmark', 'baseline.json')) : null
    const { body, upload } = await report(data, repo, api, cached)
    appendFileSync(GITHUB_STEP_SUMMARY, body + '\n')
    if (upload) {
      writeFileSync(join(RUNNER_TEMP, 'baseline.json'), JSON.stringify(upload.file))
      appendFileSync(GITHUB_OUTPUT, `baseline=${upload.name}\n`)
    }
  }
}
