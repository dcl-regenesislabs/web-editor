import { AsyncLocalStorage } from 'node:async_hooks'
import { randomBytes } from 'node:crypto'
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Credential, CredentialInfo, CredentialStore } from '@earendil-works/pi-ai'
import { object } from '../../../contract/src/assistant.ts'
import { createQuotaMonitor, DISABLED_QUOTA } from './quota.ts'
import type { QuotaMonitor, QuotaView } from './quota.ts'

/** The providers whose accounts the pool rotates; every other provider's credential is read from the auth file as is. */
export const POOLED_PROVIDERS = ['anthropic', 'openai-codex'] as const
export type PooledProvider = typeof POOLED_PROVIDERS[number]
export const isPooledProvider = (id: string): id is PooledProvider => (POOLED_PROVIDERS as readonly string[]).includes(id)
// 'primary' predates Codex accounts, and the dashboard's saved order may name it
const PRIMARY_ACCOUNT: Record<PooledProvider, string> = { anthropic: 'primary', 'openai-codex': 'primary-codex' }
const PROVIDER_NAME: Record<PooledProvider, string> = { anthropic: 'Claude', 'openai-codex': 'Codex' }
const SETUP_TOKEN = /^sk-ant-oat[\w-]{1,400}$/
const MAX_CODEX_CREDENTIAL = 16 * 1024
const ACCOUNT_FILE = /^([a-f0-9]{16})\.json$/
const ORDER_FILE = 'order.json'
const MAX_ACCOUNTS = 20
// a 429 that is not the plan's limit (a burst) parks the account briefly; a plan limit without a reset time, longer
const BURST_MS = 60_000
const UNKNOWN_RESET_MS = 60 * 60_000
const HEADER = 'anthropic-ratelimit-unified-'

export type AccountState = 'active' | 'ready' | 'limited' | 'rejected' | 'signed-out'

export interface AccountView {
  id: string
  provider: PooledProvider
  label: string
  addedAt: string | null
  /** The configured account (ANTHROPIC_OAUTH_SETUP_TOKEN or the AI_AUTH_PATH file) is managed there, not from the dashboard. */
  removable: boolean
  state: AccountState
  limitedUntil: string | null
  /** The token's last four characters, to tell accounts apart. */
  hint: string | null
  quota: QuotaView
}

type AccountErrorCode = 'invalid-token' | 'invalid-credential' | 'invalid-label' | 'invalid-order' | 'duplicate' | 'too-many' | 'not-found' | 'not-removable'

export class AccountError extends Error {
  readonly code: AccountErrorCode
  constructor(code: AccountErrorCode) {
    super(code)
    this.code = code
  }
}

/**
 * The Claude and Codex accounts the assistant spends, behind one credential store: pi asks it for the provider's
 * credential before every request, so moving to another account needs no new session. Each provider's accounts
 * are tried in the order an admin set.
 */
export interface AccountPool {
  store: CredentialStore
  imageStore?: CredentialStore
  /** Runs one turn's model requests, so each response is credited to the account its own request used. */
  scope<T>(work: () => Promise<T>): Promise<T>
  /** The account this turn's last credential was handed out for: its next response belongs to it. */
  current(): string | undefined
  responded(id: string | undefined, status: number, headers: Record<string, string>): void
  /** null while an account of the provider can take a request; else when the first limited one frees up (Infinity: none will, or there is none). */
  blockedUntil(provider?: PooledProvider): number | null
  /** The Claude plan reading of the Claude account in use. */
  quota(): QuotaView
  list(): Promise<AccountView[]>
  /** A Claude setup token, or for Codex the auth file assistant-login writes (or its `openai-codex` entry alone). */
  add(label: string, secret: string, provider?: PooledProvider): Promise<AccountView>
  remove(id: string): Promise<void>
  /** Puts these accounts of one provider in this order; the next request goes to the first that can take it. */
  reorder(ids: string[]): Promise<void>
}

interface Account {
  id: string
  provider: PooledProvider
  label: string
  addedAt: number | null
  /** null for a primary account, whose credential is the provider's entry of the shared auth file */
  file: string | null
  credential: Credential | undefined
  limitedUntil: number
  rejected: boolean
  quota: QuotaMonitor
}

type AuthData = Record<string, Credential>

const isCredential = (value: unknown): value is Credential =>
  object(value) && (value.type === 'oauth' || value.type === 'api_key')

function codexCredential(secret: string): Credential | undefined {
  if (secret.length > MAX_CODEX_CREDENTIAL) return undefined
  let parsed: unknown
  try { parsed = JSON.parse(secret) } catch { return undefined }
  const entry = object(parsed) && object(parsed['openai-codex']) ? parsed['openai-codex'] : parsed
  if (!isCredential(entry) || entry.type !== 'oauth' || typeof entry.access !== 'string' || entry.access === '' ||
    typeof entry.refresh !== 'string' || entry.refresh === '' || typeof entry.expires !== 'number') return undefined
  return entry
}

async function writePrivate(path: string, value: unknown): Promise<void> {
  const temporary = `${path}.${crypto.randomUUID()}.tmp`
  try {
    await writeFile(temporary, JSON.stringify(value), { mode: 0o600, flag: 'wx' })
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true })
  }
}

function serialized() {
  let tail: Promise<unknown> = Promise.resolve()
  return <T>(work: () => Promise<T>): Promise<T> => {
    const next = tail.then(work)
    tail = next.catch(() => {})
    return next
  }
}

function windowsAtLimit(headers: Record<string, string>): number[] {
  const resets: number[] = []
  for (const window of ['5h', '7d']) {
    if (Number(headers[`${HEADER}${window}-utilization`]) >= 1) resets.push(Number(headers[`${HEADER}${window}-reset`]))
  }
  return resets
}

/** When a 429 lets this account work again; Claude's plan headers say exactly, any other provider's retry-after at best. */
function limitedUntil(headers: Record<string, string>, now: number): number {
  const atLimit = windowsAtLimit(headers)
  if (headers[`${HEADER}status`] === 'rejected' || atLimit.length > 0) {
    const resets = [Number(headers[`${HEADER}reset`]), ...atLimit].filter((reset) => Number.isFinite(reset) && reset * 1000 > now)
    return resets.length > 0 ? Math.max(...resets) * 1000 : now + UNKNOWN_RESET_MS
  }
  const retryAfter = Number(headers['retry-after'])
  return now + (Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter * 1000, UNKNOWN_RESET_MS) : BURST_MS)
}

function credentialFile(path: string): CredentialStore & { readAll(): Promise<AuthData> } {
  const queue = serialized()
  async function readAll(): Promise<AuthData> {
    let saved: unknown
    try {
      saved = JSON.parse(await readFile(path, 'utf8'))
    } catch (error) {
      if (object(error) && error.code === 'ENOENT') return {}
      throw new Error('Could not load the assistant OAuth session file.')
    }
    if (!object(saved)) throw new Error('Invalid assistant OAuth session file.')
    return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, Credential] => isCredential(entry[1])))
  }

  return {
    readAll,
    async read(id) { return (await readAll())[id] },
    async list() {
      return Object.entries(await readAll()).map(([providerId, credential]) => ({ providerId, type: credential.type }))
    },
    modify(id, change) {
      return queue(async () => {
        const data = await readAll()
        const next = await change(data[id])
        if (next === undefined) return data[id]
        data[id] = next
        await writePrivate(path, data)
        return next
      })
    },
    delete(id) {
      return queue(async () => {
        const data = await readAll()
        if (!(id in data)) return
        delete data[id]
        await writePrivate(path, data)
      })
    }
  }
}

export async function createAccountPool(options: {
  /** The auth file holding the primary Claude and Codex credentials and every other provider's. */
  primaryPath: string
  imageAuthPath?: string
  /** Where accounts added from the dashboard are kept, one 0600 file each. */
  dir: string
  logger?: { info(message: string): void; warn(message: string): void }
  /** This service's estimated API spend so far, for each account's quota estimate. */
  spend?: () => number
  now?: () => number
}): Promise<AccountPool> {
  const now = options.now ?? Date.now
  const fresh = () => ({ limitedUntil: 0, rejected: false, quota: createQuotaMonitor({ spend: options.spend, now }) })
  const primary = credentialFile(options.primaryPath)
  const imageStore = options.imageAuthPath === undefined ? undefined :
    resolve(options.imageAuthPath) === resolve(options.primaryPath) ? primary : credentialFile(options.imageAuthPath)
  const accountQueues = new Map<string, ReturnType<typeof serialized>>()
  const queueFor = (id: string) => {
    let queue = accountQueues.get(id)
    if (queue === undefined) accountQueues.set(id, queue = serialized())
    return queue
  }

  const primaries = POOLED_PROVIDERS.map((provider): Account => ({
    id: PRIMARY_ACCOUNT[provider], provider, label: 'Configured account', addedAt: null, file: null, credential: undefined, ...fresh()
  }))
  const accounts: Account[] = []
  await mkdir(options.dir, { recursive: true, mode: 0o700 })
  for (const name of await readdir(options.dir)) {
    const id = ACCOUNT_FILE.exec(name)?.[1]
    if (id === undefined) continue
    const file = join(options.dir, name)
    const saved: unknown = await readFile(file, 'utf8').then((text) => JSON.parse(text), () => undefined)
    // files from before Codex accounts carry no provider: they are Claude's
    const provider = object(saved) && saved.provider !== undefined ? saved.provider : 'anthropic'
    if (!object(saved) || !isCredential(saved.credential) || typeof saved.label !== 'string' || typeof saved.addedAt !== 'number' ||
      typeof provider !== 'string' || !isPooledProvider(provider)) {
      options.logger?.warn(`Skipping an unreadable account file: ${name}`)
      continue
    }
    accounts.push({ id, provider, label: saved.label, addedAt: saved.addedAt, file, credential: saved.credential, ...fresh() })
  }
  accounts.sort((a, b) => (a.addedAt ?? 0) - (b.addedAt ?? 0))
  accounts.unshift(...primaries)
  const orderPath = join(options.dir, ORDER_FILE)
  const saved: unknown = await readFile(orderPath, 'utf8').then((text) => JSON.parse(text), () => undefined)
  if (Array.isArray(saved)) {
    const rank = (id: string) => { const at = saved.indexOf(id); return at === -1 ? Infinity : at }
    accounts.sort((a, b) => rank(a.id) - rank(b.id))
  }
  const saveOrder = () => writePrivate(orderPath, accounts.map((account) => account.id))

  const active = new Map<PooledProvider, string>()
  // concurrent turns share the store, so what each was handed out lives in its own async context
  const requests = new AsyncLocalStorage<{ issued?: string }>()
  const byId = (id: string | undefined) => accounts.find((account) => account.id === id)
  const usable = (account: Account, at: number) => account.credential !== undefined && !account.rejected && account.limitedUntil <= at

  const primaryOf = (provider: PooledProvider) => primaries[POOLED_PROVIDERS.indexOf(provider)]
  const ofProvider = (provider: PooledProvider) => accounts.filter((account) => account.provider === provider)

  // Both runtimes must serialize refreshes against the same file. Thumbnails stay on their own login.
  const hasCodexAccount = ofProvider('openai-codex').some((account) => account.credential !== undefined)
  const useImages = imageStore !== undefined && imageStore !== primary && !hasCodexAccount &&
    (await primary.read('openai-codex')) === undefined && (await imageStore.read('openai-codex'))?.type === 'oauth'
  const codexStore = useImages ? imageStore : primary
  if (useImages) primaryOf('openai-codex').label = 'Thumbnail account'
  const storeFor = (id: string) => id === 'openai-codex' ? codexStore : primary

  async function refreshPrimary(): Promise<AuthData> {
    const data = await primary.readAll()
    for (const account of primaries) account.credential = data[account.provider]
    if (useImages) primaryOf('openai-codex').credential = await codexStore.read('openai-codex')
    return data
  }

  // Stay on one account while it works, so its prompt cache keeps paying off.
  function choose(provider: PooledProvider): Account | undefined {
    const at = now()
    const candidates = ofProvider(provider)
    const current = active.get(provider)
    const chosen = candidates.find((account) => account.id === current && usable(account, at)) ??
      candidates.find((account) => usable(account, at)) ??
      candidates.filter((account) => account.credential !== undefined && !account.rejected).sort((a, b) => a.limitedUntil - b.limitedUntil)[0] ??
      candidates.find((account) => account.credential !== undefined)
    if (chosen !== undefined && chosen.id !== current) {
      if (current !== undefined) options.logger?.info(`${PROVIDER_NAME[provider]} account switched to "${chosen.label}"`)
      chosen.quota.rebase()
      active.set(provider, chosen.id)
    }
    return chosen
  }

  const store: CredentialStore = {
    async read(providerId) {
      if (!isPooledProvider(providerId)) return primary.read(providerId)
      await refreshPrimary()
      const chosen = choose(providerId)
      const request = requests.getStore()
      if (request !== undefined) request.issued = chosen?.id
      return chosen?.credential
    },
    async list() {
      const listed: CredentialInfo[] = Object.entries(await refreshPrimary())
        .filter(([providerId]) => !isPooledProvider(providerId))
        .map(([providerId, credential]) => ({ providerId, type: credential.type }))
      for (const provider of POOLED_PROVIDERS) {
        const credential = ofProvider(provider).find((account) => account.credential !== undefined)?.credential
        if (credential !== undefined) listed.push({ providerId: provider, type: credential.type })
      }
      return listed
    },
    async modify(providerId, change) {
      // pi refreshes inside modify right after a read: the account just issued to this turn is the one being refreshed
      const issued = byId(requests.getStore()?.issued)
      const account = !isPooledProvider(providerId) ? undefined : issued?.provider === providerId ? issued : choose(providerId)
      if (account === undefined || account.file === null) {
        const result = await storeFor(providerId).modify(providerId, change)
        if (isPooledProvider(providerId)) primaryOf(providerId).credential = result
        return result
      }
      const file = account.file
      return queueFor(account.id)(async () => {
        const next = await change(account.credential)
        if (next === undefined) return account.credential
        await writePrivate(file, { provider: account.provider, label: account.label, addedAt: account.addedAt, credential: next })
        account.credential = next
        return next
      })
    },
    async delete(providerId) {
      await storeFor(providerId).delete(providerId)
    }
  }

  function stateOf(account: Account, at: number): AccountState {
    if (account.credential === undefined) return 'signed-out'
    if (account.rejected) return 'rejected'
    if (account.limitedUntil > at) return 'limited'
    return account.id === active.get(account.provider) ? 'active' : 'ready'
  }

  function view(account: Account): AccountView {
    const at = now()
    const credential = account.credential
    return {
      id: account.id, provider: account.provider, label: account.label,
      addedAt: account.addedAt === null ? null : new Date(account.addedAt).toISOString(),
      removable: account.file !== null, state: stateOf(account, at),
      limitedUntil: account.limitedUntil > at ? new Date(account.limitedUntil).toISOString() : null,
      hint: credential?.type === 'oauth' ? credential.access.slice(-4) : null,
      quota: account.quota.view()
    }
  }

  return {
    store,
    imageStore,
    scope: (work) => requests.run({}, work),
    current: () => requests.getStore()?.issued,
    responded(id, status, headers) {
      const account = byId(id)
      if (account === undefined) return
      account.quota.record(headers)
      const at = now()
      const name = PROVIDER_NAME[account.provider]
      if (status === 429) {
        account.limitedUntil = limitedUntil(headers, at)
        options.logger?.warn(`${name} account "${account.label}" is limited until ${new Date(account.limitedUntil).toISOString()}`)
      } else if (status === 401 || status === 403) {
        account.rejected = true
        options.logger?.warn(`${name} refused the token of account "${account.label}"; replace it`)
      } else if (status < 400) {
        account.rejected = false
        account.limitedUntil = 0
      }
    },
    blockedUntil(provider = 'anthropic') {
      const at = now()
      const signedIn = ofProvider(provider).filter((account) => account.credential !== undefined)
      if (signedIn.length === 0) return Infinity
      if (signedIn.some((account) => usable(account, at))) return null
      const limited = signedIn.filter((account) => !account.rejected).map((account) => account.limitedUntil)
      return limited.length === 0 ? Infinity : Math.min(...limited)
    },
    quota: () => {
      const shown = byId(active.get('anthropic')) ?? ofProvider('anthropic').find((account) => account.credential !== undefined)
      return shown?.quota.view() ?? DISABLED_QUOTA
    },
    async list() {
      await refreshPrimary()
      // a provider nobody signed in to on the service is not offered, so its empty slot is noise
      return POOLED_PROVIDERS.flatMap((provider) => ofProvider(provider))
        .filter((account) => account.file !== null || account.credential !== undefined || account.provider === 'anthropic').map(view)
    },
    async add(rawLabel, rawSecret, provider = 'anthropic') {
      const secret = rawSecret.trim()
      const label = rawLabel.trim()
      const addedAt = now()
      let credential: Credential
      if (provider === 'anthropic') {
        if (!SETUP_TOKEN.test(secret)) throw new AccountError('invalid-token')
        // a setup token is an access token: it cannot be refreshed, and lasts a year
        credential = { type: 'oauth', access: secret, refresh: '', expires: addedAt + 365 * 24 * 60 * 60_000, setupToken: true }
      } else {
        const parsed = codexCredential(secret)
        if (parsed === undefined) throw new AccountError('invalid-credential')
        credential = parsed
      }
      if (label.length === 0 || label.length > 60 || /[\u0000-\u001f\u007f]/.test(label)) throw new AccountError('invalid-label')
      await refreshPrimary()
      const same = (other: Credential | undefined) => other?.type === 'oauth' && credential.type === 'oauth' &&
        (other.access === credential.access || (credential.refresh !== '' && other.refresh === credential.refresh))
      if (ofProvider(provider).some((account) => same(account.credential))) throw new AccountError('duplicate')
      if (accounts.length - primaries.length >= MAX_ACCOUNTS) throw new AccountError('too-many')
      const id = randomBytes(8).toString('hex')
      const file = join(options.dir, `${id}.json`)
      await writePrivate(file, { provider, label, addedAt, credential })
      const account: Account = { id, provider, label, addedAt, file, credential, ...fresh() }
      accounts.push(account)
      options.logger?.info(`${PROVIDER_NAME[provider]} account "${label}" added`)
      return view(account)
    },
    async remove(id) {
      const account = byId(id)
      if (account === undefined) throw new AccountError('not-found')
      if (account.file === null) throw new AccountError('not-removable')
      const file = account.file
      await queueFor(id)(() => rm(file, { force: true }))
      accounts.splice(accounts.indexOf(account), 1)
      accountQueues.delete(id)
      if (active.get(account.provider) === id) active.delete(account.provider)
      options.logger?.info(`${PROVIDER_NAME[account.provider]} account "${account.label}" removed`)
    },
    async reorder(ids) {
      const moved = ids.map(byId).filter((account): account is Account => account !== undefined)
      const provider = moved[0]?.provider
      if (provider === undefined || moved.length !== ids.length || new Set(ids).size !== ids.length ||
        moved.some((account) => account.provider !== provider)) throw new AccountError('invalid-order')
      // the named accounts swap places among the slots they hold; the rest stay where they are
      const slots = moved.map((account) => accounts.indexOf(account)).sort((a, b) => a - b)
      slots.forEach((slot, at) => { accounts[slot] = moved[at] })
      await saveOrder()
      // an admin's order applies from the next request, even at the cost of the current account's prompt cache
      active.delete(provider)
      options.logger?.info(`${PROVIDER_NAME[provider]} accounts reordered: ${moved.map((account) => `"${account.label}"`).join(', ')}`)
    }
  }
}
