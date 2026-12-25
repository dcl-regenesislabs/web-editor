// Polls the service's in-memory status every five seconds while the page is visible; its only writes switch the
// model and add, remove and order Claude and Codex accounts.
const POLL_MS = 5000
// listing sessions reads every recorded conversation's turns, so it refreshes less often than the status
const SESSIONS_MS = 30000
const STALE_MS = 15000
const $ = (id) => document.getElementById(id)

let last = null
let lastAt = 0
let clockOffset = 0
let timer = null
let signedOut = false
let sessionsAt = 0

const time = (iso) => iso === null ? '—' : new Date(iso).toLocaleString()
const count = (n) => typeof n === 'number' ? n.toLocaleString() : '—'
const compact = (n) => typeof n === 'number' ? new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n) : '—'
const session = (percent) => `${percent < 1 ? percent.toFixed(1) : Math.round(percent)}%`
const usd = (n) => typeof n === 'number' ? `$${n.toFixed(2)}` : '—'
const shortWallet = (wallet) => `${wallet.slice(0, 6)}…${wallet.slice(-4)}`
// running turns have not reported their tokens yet, so averages count finished turns only
const perPrompt = (total, finished) => finished > 0 ? total / finished : null
// Claude counts cached prompt text apart from input; all of it is text the model read
const read = (usage) => usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens

function el(tag, className, text) {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function bar(percent) {
  const track = el('div', 'bar')
  if (percent >= 100) track.classList.add('full')
  else if (percent >= 80) track.classList.add('warn')
  const fill = el('span')
  fill.style.width = `${Math.min(100, Math.max(0, percent))}%`
  track.append(fill)
  return track
}

// elapsed stops at the last update once the data is no longer live, so it never claims a turn is still running
function elapsed(iso) {
  const at = $('state').dataset.state === 'live' ? Date.now() : lastAt
  const s = Math.floor(Math.max(0, at + clockOffset - Date.parse(iso)) / 1000)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

function list(id, rows) {
  $(id).replaceChildren(...rows.map(([term, value]) => {
    const div = el('div')
    div.append(el('dt', '', term), el('dd', '', value))
    return div
  }))
}

function rows(id, columns, items, empty) {
  if (items.length === 0) {
    const cell = el('td', 'empty', empty)
    cell.colSpan = columns
    const row = el('tr')
    row.append(cell)
    $(id).replaceChildren(row)
    return
  }
  $(id).replaceChildren(...items.map((cells) => {
    const row = el('tr')
    for (const cell of cells) row.append(cell)
    return row
  }))
}

function setState(state, text) {
  const pill = $('state')
  pill.dataset.state = state
  pill.textContent = text
  $('signin').hidden = state !== 'signin'
  document.body.classList.toggle('stale', state !== 'live' && state !== 'loading')
}

function renderTurns() {
  if (last === null) return
  rows('turns', 4, last.turns.map((turn) => {
    const id = el('td', 'mono', turn.id.slice(0, 8))
    id.title = turn.id
    return [id, el('td', '', turn.model ?? 'resolving…'), el('td', '', time(turn.startedAt)), el('td', 'num', elapsed(turn.startedAt))]
  }), 'No turn is running.')
}

const WINDOW_NAMES = { five_hour: 'Session (5 hours)', seven_day: 'Week', seven_day_opus: 'Week · Opus', seven_day_sonnet: 'Week · Sonnet' }
const QUOTA_NOTES = {
  disabled: 'The assistant is not configured on this service.',
  unavailable: 'Appears with the next Claude reply.',
  ok: 'Shared by everything signed in to the Claude account, not only this service.'
}

function renderQuota(quota) {
  const meters = quota.windows.map((window) => {
    const meter = el('div', 'meter')
    const head = el('div', 'meter-head')
    head.append(el('span', 'meter-name', WINDOW_NAMES[window.name] ?? window.name.replaceAll('_', ' ')), el('span', 'meter-value', `${window.percent}%`))
    meter.append(head, bar(window.percent), el('span', 'hint', window.resetsAt === null ? 'Reset time unknown' : `Resets ${time(window.resetsAt)}`))
    return meter
  })
  $('quota').replaceChildren(...meters)
  $('quota').hidden = meters.length === 0
  const checked = quota.checkedAt === null ? '' : ` Last read ${time(quota.checkedAt)}.`
  $('quota-note').textContent = `${QUOTA_NOTES[quota.state] ?? quota.state}${checked}${quota.stale ? ' No reply since, so it may be out of date.' : ''}`
}

const ACCOUNT_STATES = { active: 'In use', ready: 'Ready', limited: 'At its limit', rejected: 'Token refused', 'signed-out': 'Not signed in' }
let confirming = null

function windowPercent(quota, name) {
  const window = quota.windows.find((entry) => entry.name === name)
  return window === undefined ? '—' : `${window.percent}%`
}

const PROVIDERS = { anthropic: 'Claude', 'openai-codex': 'Codex', claude: 'Claude', codex: 'Codex' }

async function removeAccount(id) {
  const response = await fetch(`api/accounts/${id}`, { method: 'DELETE', credentials: 'same-origin' })
  confirming = null
  if (!response.ok) message(`Could not remove it (${(await response.json().catch(() => ({}))).error ?? response.status}).`, 'error')
  await poll()
}

// swaps an account with its neighbour among the same provider's, which is the order that provider's turns try them in
async function moveAccount(account, step) {
  const ids = last.accounts.filter((entry) => entry.provider === account.provider).map((entry) => entry.id)
  const at = ids.indexOf(account.id)
  const to = at + step
  if (at === -1 || to < 0 || to >= ids.length) return
  const swapped = ids[to]
  ids[to] = ids[at]
  ids[at] = swapped
  const response = await fetch('api/accounts/order', {
    method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ids })
  })
  if (!response.ok) message(`Could not reorder (${(await response.json().catch(() => ({}))).error ?? response.status}).`, 'error')
  await poll()
}

function orderButton(account, step, siblings) {
  const button = el('button', 'btn quiet', step < 0 ? '↑' : '↓')
  button.type = 'button'
  button.title = step < 0 ? 'Try it earlier' : 'Try it later'
  const at = siblings.indexOf(account)
  button.disabled = at + step < 0 || at + step >= siblings.length
  button.addEventListener('click', () => { button.disabled = true; void moveAccount(account, step) })
  return button
}

function renderAccounts(accounts) {
  // no assistant credential, no account pool to add to; the pool always lists Claude's configured slot
  $('add-account').hidden = accounts.length === 0
  rows('accounts', 9, accounts.map((account) => {
    const siblings = accounts.filter((entry) => entry.provider === account.provider)
    const order = el('td', 'order')
    if (siblings.length > 1) order.append(orderButton(account, -1, siblings), orderButton(account, 1, siblings))
    const limited = account.limitedUntil === null ? '' : ` · until ${time(account.limitedUntil)}`
    const state = el('td', 'state', `${ACCOUNT_STATES[account.state] ?? account.state}${limited}`)
    state.dataset.state = account.state
    if (account.limitedUntil !== null) state.title = `Until ${time(account.limitedUntil)}`
    const actions = el('td', 'num')
    if (account.removable) {
      const button = el('button', 'btn quiet', confirming === account.id ? 'Confirm' : 'Remove')
      button.type = 'button'
      button.addEventListener('click', () => {
        if (confirming !== account.id) { confirming = account.id; renderAccounts(last.accounts); return }
        button.disabled = true
        void removeAccount(account.id)
      })
      actions.append(button)
    }
    return [
      el('td', '', account.label), el('td', '', PROVIDERS[account.provider] ?? account.provider), state,
      el('td', 'num', windowPercent(account.quota, 'five_hour')), el('td', 'num', windowPercent(account.quota, 'seven_day')),
      el('td', 'mono', account.hint === null ? '—' : `…${account.hint}`), el('td', '', account.addedAt === null ? 'configured' : time(account.addedAt)),
      order, actions
    ]
  }), 'No account is configured.')
}

let modelShown = null

function renderModel(model) {
  $('model-card').hidden = model === null
  if (model === null) return
  const select = $('model-select')
  // rebuilding the list while an admin has it open would close it on them
  const shown = JSON.stringify([model.current, model.pinned, model.options])
  if (shown !== modelShown && document.activeElement !== select) {
    modelShown = shown
    // the empty value clears the pick, so a later AI_MODEL change applies again
    const configured = el('option', '', `Configured on the service (AI_MODEL): ${model.configured ?? 'any'}`)
    configured.value = ''
    configured.selected = !model.pinned
    const groups = new Map()
    for (const option of model.options) {
      if (!groups.has(option.provider)) groups.set(option.provider, [])
      groups.get(option.provider).push(option)
    }
    const groupNodes = [...groups].map(([provider, options]) => {
      const group = el('optgroup')
      group.label = `${PROVIDERS[provider] ?? provider}${options[0].signedIn ? '' : ' · not signed in'}`
      for (const option of options) {
        const node = el('option', '', option.id)
        node.value = option.id
        node.disabled = !option.signedIn
        node.selected = model.pinned && option.id === model.current
        group.append(node)
      }
      return group
    })
    select.replaceChildren(configured, ...groupNodes)
  }
  const inUse = model.options.find((option) => option.id === model.current)
  const off = inUse !== undefined && !inUse.signedIn
  const note = $('model-note')
  note.dataset.tone = off ? 'error' : ''
  note.textContent = off
    ? `In use: ${model.current}, but no ${PROVIDERS[inUse.provider] ?? inUse.provider} account is signed in, so the assistant is off for every creator. Add one under Accounts, or switch to another model.`
    : `In use: ${model.current ?? 'any'}${model.pinned ? ', picked here' : ', as configured on the service'}. ` +
      'A switch reaches every conversation on its next turn, with what it remembers so far; creators are not told which model runs.'
}

$('model-form').addEventListener('submit', async (event) => {
  event.preventDefault()
  const button = event.target.querySelector('button')
  button.disabled = true
  const note = $('model-message')
  note.dataset.tone = ''
  note.textContent = 'Switching…'
  try {
    const response = await fetch('api/model', {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: $('model-select').value === '' ? null : $('model-select').value })
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) {
      note.dataset.tone = 'error'
      note.textContent = { 'not-signed-in': 'Add an account of that provider first.', 'unknown-model': 'The service does not know that model.' }[body.error] ??
        `Could not switch (${body.error ?? response.status}).`
      return
    }
    note.textContent = `Turns now run on ${body.current ?? 'any model'}.`
    modelShown = null
    await poll()
  } catch {
    note.dataset.tone = 'error'
    note.textContent = 'Could not reach the service.'
  } finally {
    button.disabled = false
  }
})

function message(text, tone) {
  const note = $('account-message')
  note.textContent = text
  note.dataset.tone = tone ?? ''
}

const ADD_ERRORS = {
  'invalid-token': 'That is not a token from claude setup-token.', 'invalid-label': 'Give it a name of up to 60 characters.',
  'invalid-credential': 'That is not a Codex login file from assistant-login.', 'body-too-large': 'That is too long for a login file.',
  duplicate: 'That token is already added.', 'too-many': 'Remove an account before adding another.', 'rate-limited': 'Too many changes; wait a minute.'
}

function showSecretField() {
  const codex = $('account-provider').value === 'openai-codex'
  $('account-token').closest('label').hidden = codex
  $('account-token').required = !codex
  $('account-json').closest('label').hidden = !codex
  $('account-json').required = codex
}
$('account-provider').addEventListener('change', showSecretField)

$('add-account').addEventListener('submit', async (event) => {
  event.preventDefault()
  const button = event.target.querySelector('button')
  button.disabled = true
  message('Adding…')
  try {
    const response = await fetch('api/accounts', {
      method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        provider: $('account-provider').value, label: $('account-label').value,
        token: $('account-provider').value === 'openai-codex' ? $('account-json').value : $('account-token').value
      })
    })
    const body = await response.json().catch(() => ({}))
    if (!response.ok) { message(ADD_ERRORS[body.error] ?? `Could not add it (${body.error ?? response.status}).`, 'error'); return }
    $('account-token').value = ''
    $('account-json').value = ''
    $('account-label').value = ''
    message(`Added "${body.account.label}". It is checked on the first reply it serves.`)
    await poll()
  } catch {
    message('Could not reach the service.', 'error')
  } finally {
    button.disabled = false
  }
})

function allowanceCell(percent) {
  const cell = el('td')
  if (typeof percent !== 'number') { cell.textContent = '—'; return cell }
  cell.append(bar(percent), el('span', '', `${percent}%`))
  return cell
}

const mb = (bytes) => typeof bytes === 'number' ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : '—'

function renderPool(pool) {
  $('pool-card').hidden = pool === null
  if (pool === null) return
  const wallet = (address) => {
    const cell = el('td', 'mono', shortWallet(address))
    cell.title = address
    return cell
  }
  rows('pool-names', 5, pool.names.map((name) => [
    el('td', 'mono', name.name), el('td', 'num', `${count(name.leases)} / ${count(pool.limits.leasesPerName)}`),
    el('td', 'num', name.whitelisted ? `${mb(name.usedSpace)} · exempt` : `${mb(name.usedSpace)} / ${mb(name.allowedSpace)}`),
    el('td', '', name.canDeploy === null ? '—' : name.canDeploy ? 'Yes' : 'Not granted'), name.owner === null ? el('td', '', '—') : wallet(name.owner)
  ]), 'No pool NAMEs.')
  rows('pool-leases', 5, pool.leases.map((lease) => [
    wallet(lease.wallet), el('td', 'mono', `${lease.name} ${lease.zone.x},${lease.zone.y}`),
    el('td', '', lease.scene?.title || (lease.scene === null ? 'No scene yet' : '—')), el('td', 'num', mb(lease.scene?.bytes)),
    el('td', '', time(lease.scene?.publishedAt ?? lease.leasedAt))
  ]), 'Nobody holds a shared world.')
  list('pool-service', [
    ['Pool wallet', pool.signer], ['Worlds server', pool.worldsContent], ['Uploads pending', `${count(pool.pending)} / ${count(pool.limits.pendingDeploys)}`],
    ['Largest scene', mb(pool.limits.maxSceneBytes)], ['Blocked wallets', pool.blocked.length === 0 ? 'None' : pool.blocked.map((b) => `${shortWallet(b.wallet)}: ${b.reason}`).join('; ')]
  ])
}

function render(status) {
  const usage = status.sinceStart.usage
  $('sessions').textContent = count(status.sessions)
  $('running').textContent = count(status.turns.length)
  $('prompts').textContent = count(usage.prompts)
  $('tokens').textContent = compact(usage.inputTokens + usage.outputTokens)
  const tokens = read(usage) + usage.outputTokens
  const average = perPrompt(tokens, usage.finishedTurns)
  const rate = status.quota.sessionPercentPerUsd
  const costPerPrompt = perPrompt(usage.estimatedCostUsd, usage.finishedTurns)
  const perPromptSession = rate === null || costPerPrompt === null ? null : costPerPrompt * rate
  $('prompts-hint').textContent = perPromptSession === null ? 'since the service started' : `≈ ${session(perPromptSession)} of a session each`
  $('tokens-hint').textContent = usage.incompleteTurns > 0 ? `${usage.incompleteTurns} turns without usage` : 'read + written, cache included'
  $('usage-note').textContent = rate === null
    ? 'Session % appears once the Claude plan reading has moved with this service\'s use.'
    : 'Session % is estimated from how the plan\'s 5-hour reading moved with this service\'s use; other use of the account inflates it.'
  renderTurns()
  renderQuota(status.quota)
  renderAccounts(status.accounts)
  renderModel(status.model)

  rows('users', 10, status.users.map((user) => {
    const wallet = el('td', 'mono', shortWallet(user.wallet))
    wallet.title = user.wallet
    return [
      wallet, el('td', 'num', count(user.prompts)), el('td', 'num', compact(read(user))), el('td', 'num', compact(user.outputTokens)),
      el('td', 'num', rate === null ? '—' : `≈ ${session(user.estimatedCostUsd * rate)}`),
      el('td', 'num', usd(user.estimatedCostUsd)), allowanceCell(user.allowance?.dailyPercent), allowanceCell(user.allowance?.weeklyPercent),
      el('td', 'num', count(user.running)), el('td', '', time(user.lastActiveAt))
    ]
  }), 'Nobody has used the assistant since the service started.')

  list('usage', [
    ['Prompts', count(usage.prompts)], ['Input tokens', count(usage.inputTokens)], ['Output tokens', count(usage.outputTokens)],
    ['Cache reads', count(usage.cacheReadTokens)], ['Cache writes', count(usage.cacheWriteTokens)],
    ['Est. API cost', `${usd(usage.estimatedCostUsd)} (not the plan's bill)`],
    ['Tokens per prompt', compact(average)],
    ['Session per prompt', perPromptSession === null ? '—' : `≈ ${session(perPromptSession)}`]
  ])

  const t = status.sinceStart.turns
  const r = status.sinceStart.rejected
  list('since', [
    ['Completed', count(t.completed)], ['Failed', count(t.failed)], ['Cancelled', count(t.cancelled)],
    ['Disconnected', count(t.disconnected)], ['Timed out', count(t.timed_out)],
    ['Refused', count(r.invalid + r.busy + r.limited + r.allowance + r.unavailable)]
  ])

  const media = status.sinceStart.media
  const plan = status.mediaPlan
  const minutes = media.soundSeconds / 60
  list('media', [
    ['Images', `${count(media.images)}${media.failedImages > 0 ? ` (${count(media.failedImages)} failed)` : ''}`],
    ['Sounds', `${count(media.sounds)}${media.failedSounds > 0 ? ` (${count(media.failedSounds)} failed)` : ''}`],
    ['Audio made', `${minutes.toFixed(1)} min`],
    ['ChatGPT plan, this week', plan.weeklyPercent === null ? '—' : `${plan.weeklyPercent.toFixed(2)}%`],
    ['Plan counted up to', time(plan.asOf)], ['Plan resets', time(plan.resetsAt)],
    ...plan.models.map((row) => [row.model, `${row.percent.toFixed(2)}%`])
  ])
  $('media-note').textContent = plan.checkedAt === null
    ? 'The ChatGPT plan (AI_IMAGE_AUTH_PATH) has not been read.'
    : 'The plan is the whole ChatGPT account\'s, by the model it went to; anything else signed in to it counts too. ChatGPT updates it about once a day.'

  const tel = status.telemetry
  list('service', [
    ['Service started', time(status.startedAt)], ['Version', status.version ?? '—'], ['Last update', time(status.now)],
    ['Telemetry', tel.enabled ? 'Segment' : 'Off'], ['Queued events', count(tel.queued)], ['Delivered', count(tel.delivered)],
    ['Failed attempts', count(tel.failedAttempts)], ['Dropped events', count(tel.dropped)],
    ['Last delivery', time(tel.lastDeliveryAt)], ['Last failure', tel.lastFailure === null ? '—' : `${tel.lastFailure} · ${time(tel.lastFailureAt)}`]
  ])

  renderPool(status.pool)

  const history = $('history')
  history.hidden = status.historyUrl === null
  if (status.historyUrl !== null) history.href = status.historyUrl
}

function link(href, text, download) {
  const a = el('a', '', text)
  a.href = href
  if (download) a.download = ''
  return a
}

async function pollSessions() {
  if (Date.now() - sessionsAt < SESSIONS_MS) return
  sessionsAt = Date.now()
  const response = await fetch('api/sessions', { credentials: 'same-origin', cache: 'no-store', redirect: 'manual' })
  if (!response.ok) return
  const { enabled, sessions } = await response.json()
  $('sessions-card').hidden = !enabled
  if (!enabled) return
  rows('session-rows', 10, sessions.map((s) => {
    const wallet = el('td', 'mono', shortWallet(s.wallet))
    wallet.title = s.wallet
    const prompt = el('td', '', s.firstPrompt.length > 60 ? `${s.firstPrompt.slice(0, 60)}…` : s.firstPrompt)
    prompt.title = s.firstPrompt
    const base = `api/sessions/${s.wallet}/${s.conversation}`
    const open = el('td')
    open.append(link(base, 'turns'), ' · ', link(`${base}/session.jsonl`, 'transcript', true))
    const t = s.tokens
    return [
      el('td', '', time(s.updatedAt)), wallet, el('td', 'mono', s.projectId), prompt, el('td', 'num', count(s.turns)),
      el('td', 'num', count(s.steps)), el('td', 'num', compact(t.input + t.cacheRead + t.cacheWrite)), el('td', 'num', compact(t.output)),
      el('td', 'num', usd(s.cost)), open
    ]
  }), 'No sessions recorded yet.')
}

async function poll() {
  try {
    // An expired Access session answers with a redirect to the sign-in page, not with this API.
    const response = await fetch('api/status', { credentials: 'same-origin', cache: 'no-store', redirect: 'manual' })
    const type = response.headers.get('content-type') ?? ''
    if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403 || (response.ok && !type.includes('application/json'))) {
      signedOut = true
      setState('signin', 'Signed out — showing the last update')
      stop()
      return
    }
    if (!response.ok) throw new Error(String(response.status))
    const status = await response.json()
    last = status
    lastAt = Date.now()
    clockOffset = Date.parse(status.now) - Date.now()
    setState('live', 'Live')
    render(status)
    // the session list is extra: failing it must not mark the dashboard disconnected
    await pollSessions().catch((error) => { console.warn('Recorded sessions could not be listed', error) })
  } catch {
    if (last === null) setState('disconnected', 'Cannot reach the service')
    else setState('disconnected', `Disconnected — last update ${time(new Date(lastAt).toISOString())}`)
  }
}

function tick() {
  if (last !== null && !signedOut && Date.now() - lastAt > STALE_MS && $('state').dataset.state === 'live') {
    setState('stale', `Stale — last update ${time(new Date(lastAt).toISOString())}`)
  }
  renderTurns()
}

function start() {
  if (timer !== null || signedOut) return
  void poll()
  timer = setInterval(() => { void poll() }, POLL_MS)
}

function stop() {
  if (timer !== null) clearInterval(timer)
  timer = null
}

document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start() })
$('signin').addEventListener('click', () => { location.reload() })
setInterval(tick, 1000)
if (!document.hidden) start()
