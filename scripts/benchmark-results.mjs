import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const sender = 264466120
const marker = '<!-- editor-benchmark-results:v1 -->'
const positiveInteger = n => Number.isSafeInteger(n) && n > 0
const commit = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value)
const digest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)
const artifactName = ({ base, profile }) => `editor-baseline-v1-${base}-${profile}`

function exact(value, keys, optional = []) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    keys.every(key => Object.hasOwn(value, key)) && Object.keys(value).every(key => keys.includes(key) || optional.includes(key))
}

function metrics(row, revision) {
  return exact(row, ['model', 'revision', 'seconds', 'clean', 'generated', 'catalog', 'assertions'], ['tokens']) &&
    (!Object.hasOwn(row, 'tokens') || positiveInteger(row.tokens)) &&
    row.revision === revision && typeof row.model === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/.test(row.model) &&
    Number.isFinite(row.seconds) && row.seconds >= 0 && typeof row.clean === 'boolean' &&
    [row.generated, row.catalog, row.assertions].every(n => Number.isSafeInteger(n) && n >= 0)
}

export function dispatch(event, repo) {
  const data = event.client_payload
  if (event.action !== 'editor-benchmark-results' || event.sender?.id !== sender || event.repository?.full_name !== repo) {
    throw new Error('Unexpected benchmark sender or repository.')
  }
  if (!exact(data, ['pr', 'head', 'base', 'profile', 'baseline', 'candidate'], ['request']) ||
      !positiveInteger(data.pr) || !commit(data.head) || !commit(data.base) ||
      !digest(data.profile) || (Object.hasOwn(data, 'request') && !digest(data.request)) ||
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
    if (artifact.name !== name || artifact.expired !== false || !positiveInteger(artifact.id) ||
        source?.head_branch !== 'main' || !positiveInteger(source.id) || !commit(source.head_sha)) continue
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

function trialIssues(label, row) {
  const issues = []
  if (!row.clean) issues.push(`${label} trial or build failed.`)
  if (!row.assertions) issues.push(`${label} passed no state assertions.`)
  if (row.seconds <= 0 || row.seconds > 180) issues.push(`${label} time is outside the 180-second trial window.`)
  if (!row.tokens) issues.push(`${label} token usage is unavailable.`)
  return issues
}

function comparison({ base, head, candidate }, baseline, source, issues) {
  const clean = row => row.clean ? 'Yes' : 'No'
  return [
    marker,
    '### Assistant benchmark · rooftop-run',
    '',
    `Model \`${candidate.model}\` · Main run ${source}`,
    '',
    issues.length ? `**Benchmark hold** ${issues.join(' ')}`
      : '**Benchmark pass** Both builds loaded cleanly and passed state checks. PR time and token usage were at most 10% above main.',
    '',
    `| Metric | main \`${base.slice(0, 12)}\` | PR \`${head.slice(0, 12)}\` |`,
    '| --- | ---: | ---: |',
    `| Time (s) | ${baseline.seconds} | ${candidate.seconds} |`,
    `| Total tokens | ${baseline.tokens ?? 'Unknown'} | ${candidate.tokens ?? 'Unknown'} |`,
    `| Turn succeeded and last build loaded cleanly | ${clean(baseline)} | ${clean(candidate)} |`,
    `| Generated placements | ${baseline.generated} | ${candidate.generated} |`,
    `| Catalog placements | ${baseline.catalog} | ${candidate.catalog} |`,
    `| Passed assertions | ${baseline.assertions} | ${candidate.assertions} |`
  ].join('\n')
}

export async function report(data, repo, api, cached) {
  const { base, candidate, profile } = data
  if (!data.baseline && (!exact(cached, ['profile', 'baseline']) || cached.profile !== profile ||
      !metrics(cached.baseline, base) || !cached.baseline.clean || cached.baseline.model !== candidate.model)) {
    throw new Error('Invalid cached baseline. Check the main artifact before re-requesting review from regenesis-claw.')
  }
  const baseline = data.baseline ?? cached.baseline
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
  const mainIssues = trialIssues('Main', baseline)
  const issues = [...mainIssues, ...trialIssues('PR', candidate)]
  const request = digest(data.request) ? data.request : null
  if (!request) issues.push('Missing review request ID.')
  if (pr.draft !== false) issues.push('PR must be ready for review.')
  if (pr.base.sha !== base) issues.push('Main changed during the review.')
  if (baseline.seconds > 0 && candidate.seconds > baseline.seconds * 1.1) issues.push('PR took over 10% longer than main.')
  if (baseline.tokens && candidate.tokens > baseline.tokens * 1.1) issues.push('PR used over 10% more tokens than main.')
  const source = data.baseline ? (mainIssues.length ? 'fresh, excluded from cache' : 'fresh') : 'cached'
  const body = comparison(data, baseline, source, issues)
  if (existing) await api(`/issues/comments/${existing.id}`, 'PATCH', { body })
  else await api(comments, 'POST', { body })
  const upload = data.baseline && !mainIssues.length
    ? { name: artifactName(data), file: { profile: data.profile, baseline: data.baseline } }
    : null
  const verdict = issues.length ? 'hold' : 'ready'
  const outcome = request ? { name: `editor-${verdict}-v1-${request}`, file: { ...data, baseline } } : null
  return { body, upload, outcome }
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
    const { body, upload, outcome } = await report(data, repo, api, cached)
    appendFileSync(GITHUB_STEP_SUMMARY, body + '\n')
    for (const [key, artifact] of Object.entries({ baseline: upload, outcome })) {
      if (!artifact) continue
      writeFileSync(join(RUNNER_TEMP, `${key}.json`), JSON.stringify(artifact.file))
      appendFileSync(GITHUB_OUTPUT, `${key}=${artifact.name}\n`)
    }
  }
}
