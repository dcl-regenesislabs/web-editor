import { readFileSync } from 'node:fs'
import type { ILoggerComponent } from '@well-known-components/interfaces'
import { object } from '../../../contract/src/assistant.ts'
import { AccountError, isPooledProvider } from '../ai/accounts.ts'
import type { AccountPool, AccountView } from '../ai/accounts.ts'
import { ModelChoiceError } from '../ai/types.ts'
import type { ModelChoice, ModelOption } from '../ai/types.ts'
import { DISABLED_DELIVERY } from '../ai/analytics.ts'
import type { DeliveryHealth } from '../ai/analytics.ts'
import { createOperations } from '../ai/operations.ts'
import type { Operations, OperationsSnapshot, UserActivity } from '../ai/operations.ts'
import { DISABLED_QUOTA } from '../ai/quota.ts'
import type { QuotaView } from '../ai/quota.ts'
import { NO_MEDIA_PLAN } from '../ai/media-plan.ts'
import type { MediaPlanView } from '../ai/media-plan.ts'
import { createRateLimiter } from '../config.ts'
import { createAccessVerifier } from './access.ts'
import type { PoolStatus } from '../pool/pool.ts'
import type { SessionLog } from '../ai/session-log.ts'
import type { AccessVerifier } from './access.ts'

const asset = (name: string) => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')
const PAGE = asset('dashboard.html')
const SCRIPT = asset('dashboard.js')
const STYLE = asset('dashboard.css')

/** The service's own per-wallet allowance (ASSISTANT_DAILY_LIMIT / _WEEKLY_LIMIT), not the provider plan. */
export interface Allowance {
  dailyPercent: number
  weeklyPercent: number
}

export interface AdminStatus extends Omit<OperationsSnapshot, 'users'> {
  users: Array<UserActivity & { allowance: Allowance | null }>
  now: string
  version: string | null
  quota: QuotaView
  /** The ChatGPT plan images and sounds run on. */
  mediaPlan: MediaPlanView
  /** The Claude and Codex accounts turns go to, each provider's in the order they are tried. */
  accounts: AccountView[]
  /** The model every turn runs on; null while the assistant is off. */
  model: { current: string | null; configured: string | null; pinned: boolean; options: ModelOption[] } | null
  telemetry: DeliveryHealth
  historyUrl: string | null
  /** Shared worlds; null while the pool is off or could not be read. */
  pool: PoolStatus | null
}

export interface AdminComponent {
  /** null when the request is not an admin path. */
  handle(request: Request): Promise<Response | null>
}

export type AdminAccess =
  | { kind: 'cloudflare-access'; verifier: AccessVerifier }
  /** Loopback development only: no sign-in. */
  | { kind: 'local' }

const SECURITY_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
}

function respond(status: number, body: string, type: string): Response {
  return new Response(body, { status, headers: { ...SECURITY_HEADERS, 'content-type': type } })
}

const json = (status: number, value: unknown) => respond(status, JSON.stringify(value), 'application/json')

const ACCOUNT_ERRORS: Record<AccountError['code'], number> = {
  'invalid-token': 400, 'invalid-credential': 400, 'invalid-label': 400, 'invalid-order': 400,
  duplicate: 409, 'too-many': 409, 'not-found': 404, 'not-removable': 403
}
const MODEL_ERRORS: Record<ModelChoiceError['code'], number> = { 'unknown-model': 400, 'not-signed-in': 409 }
// a Codex credential is two JWTs and a refresh token
const MAX_BODY = 24 * 1024
const WRITES_PER_MINUTE = 20

// Access cookies are SameSite Lax, but a write must also come from this page: refuse other sites' requests
function sameOrigin(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site')
  if (site !== null && site !== 'same-origin') return false
  const origin = request.headers.get('origin')
  if (origin === null || !URL.canParse(origin)) return false
  return new URL(origin).host === (request.headers.get('host') ?? new URL(request.url).host)
}

// the page always sends a length, so a body without one (or a longer one) is refused before it is read
async function readSmallBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get('content-length') ?? NaN)
  if (!Number.isSafeInteger(declared) || declared > MAX_BODY) return null
  const text = await request.text()
  return new TextEncoder().encode(text).byteLength > MAX_BODY ? null : text
}

function cookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) return value.join('=') || undefined
  }
  return undefined
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1'])

/** Admin is off until Cloudflare Access and the admin list are both configured. */
export function adminAccessFromConfig(vars: {
  teamDomain?: string; audience?: string; local?: string; host?: string; production: boolean
}): AdminAccess | null {
  const { teamDomain, audience } = vars
  if (vars.local === '1') {
    if (vars.production) throw new Error('ADMIN_LOCAL must not be set in production')
    if (!LOOPBACK.has(vars.host ?? '')) throw new Error('ADMIN_LOCAL needs HTTP_SERVER_HOST on loopback')
    return { kind: 'local' }
  }
  if (!teamDomain && !audience) return null
  if (!teamDomain || !audience) {
    throw new Error('Set both CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD to enable /admin/')
  }
  if (!/^[a-z0-9-]+$/i.test(teamDomain)) throw new Error('CF_ACCESS_TEAM_DOMAIN is the team slug before .cloudflareaccess.com')
  return { kind: 'cloudflare-access', verifier: createAccessVerifier({ teamDomain, audience }) }
}

export function createAdminComponent({ logs }: { logs: ILoggerComponent }, options: {
  access: AdminAccess | null
  basePath?: string
  version?: string
  historyUrl?: string
  operations?: Operations
  quota?: () => QuotaView
  mediaPlan?: () => MediaPlanView
  telemetry?: () => DeliveryHealth
  allowance?: (wallet: string) => Promise<Allowance>
  pool?: () => Promise<PoolStatus>
  /** Claude and Codex accounts admins may add, remove and order; unset, the dashboard only shows usage. */
  accounts?: AccountPool
  /** The model admins may switch every turn to; unset, the dashboard does not offer it. */
  models?: ModelChoice
  /** Recorded assistant sessions (ASSISTANT_SESSION_LOG); unset, the session API answers 404. */
  sessions?: SessionLog
}): AdminComponent {
  const logger = logs.getLogger('admin')
  const root = `${options.basePath ?? ''}/admin`
  const operations = options.operations ?? createOperations()
  const writes = createRateLimiter()

  /** Who is signed in, false when nobody is. */
  async function allowed(request: Request): Promise<string | false | 'unavailable'> {
    const access = options.access
    if (access === null) return false
    // another site's name can resolve to this machine
    if (access.kind === 'local') return LOOPBACK.has(new URL(request.url).hostname.replace(/^\[|\]$/g, '')) && 'local admin'
    // Cloudflare adds the header at its edge; the cookie covers a request that reached the origin directly
    const token = request.headers.get('cf-access-jwt-assertion') ?? cookie(request, 'CF_Authorization')
    if (token === undefined || token === '') return false
    try {
      // the Access application's policy is the admin list: a person it let in holds a token for this audience
      return await access.verifier.verify(token) ?? false
    } catch {
      logger.error('Cloudflare Access keys could not be fetched')
      return 'unavailable'
    }
  }

  async function status(): Promise<AdminStatus> {
    const snapshot = operations.snapshot()
    const users = await Promise.all(snapshot.users.map(async (user) => {
      const allowance = options.allowance === undefined ? null : await options.allowance(user.wallet)
        .then(({ dailyPercent, weeklyPercent }) => ({ dailyPercent, weeklyPercent }), () => null)
      return { ...user, allowance }
    }))
    return {
      ...snapshot,
      users,
      now: new Date().toISOString(),
      version: options.version ?? null,
      quota: options.quota?.() ?? DISABLED_QUOTA,
      mediaPlan: options.mediaPlan?.() ?? NO_MEDIA_PLAN,
      accounts: await options.accounts?.list() ?? [],
      model: options.models === undefined ? null : {
        current: options.models.current(), configured: options.models.configured, pinned: options.models.pinned(),
        options: await options.models.options()
      },
      telemetry: options.telemetry?.() ?? DISABLED_DELIVERY,
      historyUrl: options.historyUrl ?? null,
      pool: options.pool === undefined ? null : await options.pool().catch(() => {
        logger.error('Pool status could not be read')
        return null
      })
    }
  }

  async function jsonBody(request: Request): Promise<{ body: Record<string, unknown> } | Response> {
    if (!(request.headers.get('content-type') ?? '').startsWith('application/json')) return json(415, { error: 'json-required' })
    const text = await readSmallBody(request)
    if (text === null) return json(413, { error: 'body-too-large' })
    let body: unknown
    try { body = JSON.parse(text) } catch { return json(400, { error: 'invalid-json' }) }
    return object(body) ? { body } : json(400, { error: 'invalid-body' })
  }

  async function changeAccounts(request: Request, admin: string, id: string | undefined): Promise<Response> {
    const accounts = options.accounts
    if (accounts === undefined) return json(404, { error: 'not-found' })
    if (!sameOrigin(request)) return json(403, { error: 'cross-site' })
    if (writes.take('accounts', Date.now(), WRITES_PER_MINUTE) > 0) return json(429, { error: 'rate-limited' })
    try {
      if (id !== undefined && id !== 'order') {
        await accounts.remove(id)
        logger.info(`${admin} removed account ${id}`)
        return json(200, { ok: true })
      }
      const read = await jsonBody(request)
      if (read instanceof Response) return read
      const { body } = read
      if (id === 'order') {
        if (!Array.isArray(body.ids) || !body.ids.every((entry): entry is string => typeof entry === 'string')) return json(400, { error: 'invalid-body' })
        await accounts.reorder(body.ids)
        logger.info(`${admin} reordered accounts ${body.ids.join(',')}`)
        return json(200, { ok: true })
      }
      const provider = body.provider ?? 'anthropic'
      if (typeof body.token !== 'string' || typeof body.label !== 'string' || typeof provider !== 'string' || !isPooledProvider(provider)) {
        return json(400, { error: 'invalid-body' })
      }
      const account = await accounts.add(body.label, body.token, provider)
      logger.info(`${admin} added ${provider} account ${account.id} "${account.label}"`)
      return json(201, { account })
    } catch (error) {
      if (error instanceof AccountError) return json(ACCOUNT_ERRORS[error.code], { error: error.code })
      throw error
    }
  }

  async function changeModel(request: Request, admin: string): Promise<Response> {
    const models = options.models
    if (models === undefined) return json(404, { error: 'not-found' })
    if (!sameOrigin(request)) return json(403, { error: 'cross-site' })
    if (writes.take('model', Date.now(), WRITES_PER_MINUTE) > 0) return json(429, { error: 'rate-limited' })
    const read = await jsonBody(request)
    if (read instanceof Response) return read
    const model = read.body.model
    if (model !== null && (typeof model !== 'string' || model.length > 120)) return json(400, { error: 'invalid-body' })
    try {
      await models.set(model)
    } catch (error) {
      if (error instanceof ModelChoiceError) return json(MODEL_ERRORS[error.code], { error: error.code })
      throw error
    }
    logger.info(`${admin} set the assistant model to ${model ?? 'the configured one'}`)
    return json(200, { current: models.current() })
  }

  async function readSessions(rest: string, admin: string): Promise<Response> {
    const sessions = options.sessions
    if (rest === '') return json(200, { enabled: sessions !== undefined, sessions: await sessions?.list() ?? [] })
    const match = /^\/(0x[a-f0-9]{40})\/([a-f0-9]{32})(\/session\.jsonl)?$/.exec(rest)
    if (sessions === undefined || match === null) return json(404, { error: 'not-found' })
    const [, wallet, conversation, file] = match
    if (file === undefined) {
      const turns = await sessions.turns(wallet, conversation)
      return turns === null ? json(404, { error: 'not-found' }) : json(200, { wallet, conversation, turns })
    }
    const transcript = await sessions.transcript(wallet, conversation)
    if (transcript === null) return json(404, { error: 'not-found' })
    // a download of someone's conversation is worth a line in the log
    logger.info(`${admin} downloaded assistant session ${wallet}/${conversation}`)
    return new Response(transcript, {
      status: 200,
      headers: {
        ...SECURITY_HEADERS, 'content-type': 'application/x-ndjson; charset=utf-8',
        'content-disposition': `attachment; filename="session-${wallet.slice(0, 10)}-${conversation}.jsonl"`
      }
    })
  }

  return {
    async handle(request) {
      const path = new URL(request.url).pathname
      if (path !== root && !path.startsWith(`${root}/`)) return null
      if (options.access === null) return json(404, { error: 'not-found' })
      const accountPath = /^\/api\/accounts(?:\/([a-z0-9-]+))?$/.exec(path.slice(root.length))
      const modelPath = path === `${root}/api/model`
      const write = (modelPath && request.method === 'POST') ||
        (accountPath !== null && (accountPath[1] === undefined || accountPath[1] === 'order' ? request.method === 'POST' : request.method === 'DELETE'))
      if (request.method !== 'GET' && request.method !== 'HEAD' && !write) return json(405, { error: 'method-not-allowed' })
      const verdict = await allowed(request)
      const api = path.startsWith(`${root}/api/`)
      if (verdict === 'unavailable') return api ? json(503, { error: 'access-unavailable' }) : respond(503, 'Sign-in is unavailable. Try again shortly.', 'text/plain; charset=utf-8')
      if (!verdict) return api ? json(401, { error: 'access-required' }) : respond(401, 'Sign in through Cloudflare Access to open this page.', 'text/plain; charset=utf-8')
      if (path === root) return new Response(null, { status: 308, headers: { ...SECURITY_HEADERS, location: `${root}/` } })
      if (path === `${root}/`) return respond(200, PAGE, 'text/html; charset=utf-8')
      if (path === `${root}/dashboard.js`) return respond(200, SCRIPT, 'text/javascript; charset=utf-8')
      if (path === `${root}/dashboard.css`) return respond(200, STYLE, 'text/css; charset=utf-8')
      if (path === `${root}/api/status`) return json(200, await status())
      if (path === `${root}/api/sessions` || path.startsWith(`${root}/api/sessions/`)) {
        return readSessions(path.slice(`${root}/api/sessions`.length), verdict)
      }
      if (write && modelPath) return changeModel(request, verdict)
      if (write && accountPath !== null) return changeAccounts(request, verdict, accountPath[1])
      return json(404, { error: 'not-found' })
    }
  }
}
