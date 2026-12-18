import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { AccountError, createAccountPool } from './accounts.ts'
import { seedSetupToken } from './setup-token.ts'

const directories: string[] = []
afterEach(async () => { for (const directory of directories.splice(0)) await rm(directory, { recursive: true, force: true }) })

async function pool(now?: () => number) {
  const root = await mkdtemp(join(tmpdir(), 'claude-accounts-'))
  directories.push(root)
  const primaryPath = join(root, '.auth.json')
  await seedSetupToken(primaryPath, 'sk-ant-oat-first')
  const options = { primaryPath, dir: join(root, 'claude-accounts'), now }
  return { options, primaryPath, accounts: await createAccountPool(options) }
}

const token = async (accounts: Awaited<ReturnType<typeof createAccountPool>>) => {
  const credential = await accounts.store.read('anthropic')
  return credential?.type === 'oauth' ? credential.access : undefined
}

it('keeps added accounts in their own private files across a restart, and only those can be removed', async () => {
  const { options, primaryPath, accounts } = await pool()
  const added = await accounts.add('Team 2', 'sk-ant-oat-second')
  await expect(accounts.add('Again', 'sk-ant-oat-second')).rejects.toThrow(new AccountError('duplicate'))
  await expect(accounts.add('Bad', 'not-a-token')).rejects.toThrow(new AccountError('invalid-token'))
  await expect(accounts.remove('primary')).rejects.toThrow(new AccountError('not-removable'))
  expect(await readFile(primaryPath, 'utf8')).not.toContain('sk-ant-oat-second')
  const [file] = await readdir(options.dir)
  expect((await stat(join(options.dir, file))).mode & 0o777).toBe(0o600)

  const restarted = await createAccountPool(options)
  expect((await restarted.list()).map(({ label, hint }) => ({ label, hint }))).toEqual([
    { label: 'Configured account', hint: 'irst' }, { label: 'Team 2', hint: 'cond' }
  ])
  await restarted.remove(added.id)
  expect((await (await createAccountPool(options)).list()).map((account) => account.label)).toEqual(['Configured account'])
})

it('parks a burst briefly, a plan limit until its reset, and skips a token Claude refuses', async () => {
  let clock = Date.parse('2026-10-28T12:00:00Z')
  const { accounts } = await pool(() => clock)
  await accounts.add('Second', 'sk-ant-oat-second')
  await accounts.add('Third', 'sk-ant-oat-third')
  await accounts.scope(async () => {
    expect(await token(accounts)).toBe('sk-ant-oat-first')
    accounts.responded(accounts.current(), 429, {})
    expect(await token(accounts)).toBe('sk-ant-oat-second')
    clock += 61_000
    // the first is free again, but the pool stays on the account that works
    expect(await token(accounts)).toBe('sk-ant-oat-second')

    const reset = clock / 1000 + 5 * 3600
    accounts.responded(accounts.current(), 429, {
      'anthropic-ratelimit-unified-status': 'rejected', 'anthropic-ratelimit-unified-reset': String(reset)
    })
    expect(await token(accounts)).toBe('sk-ant-oat-first')
    accounts.responded(accounts.current(), 401, {})
    expect(await token(accounts)).toBe('sk-ant-oat-third')
    accounts.responded(accounts.current(), 429, { 'anthropic-ratelimit-unified-7d-utilization': '1.0', 'anthropic-ratelimit-unified-7d-reset': String(reset + 3600) })
    expect(accounts.blockedUntil()).toBe(reset * 1000)
  })
  expect((await accounts.list()).map((account) => account.state)).toEqual(['rejected', 'limited', 'limited'])
})

it('credits each response to the account its own turn was handed, while turns overlap', async () => {
  const { accounts } = await pool()
  await accounts.add('Second', 'sk-ant-oat-second')
  let answer!: () => void
  const answered = new Promise<void>((resolve) => { answer = resolve })
  let handed!: () => void
  const slowHasToken = new Promise<void>((resolve) => { handed = resolve })
  const slow = accounts.scope(async () => {
    expect(await token(accounts)).toBe('sk-ant-oat-first')
    handed()
    await answered
    accounts.responded(accounts.current(), 401, {})
  })
  // the overlap starts once the slow turn holds the first account; before that the limit below could move it too
  await slowHasToken
  // another turn hits the first account's limit, and the next one moves to the second
  await accounts.scope(async () => {
    await token(accounts)
    accounts.responded(accounts.current(), 429, { 'anthropic-ratelimit-unified-status': 'rejected' })
  })
  await accounts.scope(async () => expect(await token(accounts)).toBe('sk-ant-oat-second'))
  answer()
  await slow
  expect((await accounts.list()).map((account) => account.state)).toEqual(['rejected', 'active'])
})

const codexLogin = (access: string, refresh: string) => JSON.stringify({ 'openai-codex': { type: 'oauth', access, refresh, expires: Date.now() + 3600_000 } })

it('shares thumbnail refreshes without copying the login or rotating thumbnails with chat', async () => {
  const { options, primaryPath } = await pool()
  const imageAuthPath = join(options.dir, 'images.json')
  await writeFile(imageAuthPath, codexLogin('original', 'refresh'))
  const accounts = await createAccountPool({ ...options, imageAuthPath })
  const provider = 'openai-codex'
  expect(await accounts.store.read(provider)).toMatchObject({ access: 'original' })
  await accounts.store.modify(provider, async (c) => c?.type === 'oauth' ? { ...c, access: 'renewed' } : undefined)
  expect(await accounts.imageStore?.read(provider)).toMatchObject({ access: 'renewed' })
  expect(await readFile(primaryPath, 'utf8')).not.toContain(provider)
  const added = await accounts.add('Chat', codexLogin('dedicated', 'other'), provider)
  await accounts.reorder([added.id, 'primary-codex'])
  expect(await accounts.store.read(provider)).toMatchObject({ access: 'dedicated' })
  expect(await accounts.imageStore?.read(provider)).toMatchObject({ access: 'renewed' })

  const restarted = await createAccountPool({ ...options, imageAuthPath })
  expect((await restarted.list()).filter((a) => a.provider === provider)).toMatchObject([{ label: 'Chat' }])
  expect(await restarted.imageStore?.read(provider)).toMatchObject({ access: 'renewed' })
})

it('pools Codex logins apart from Claude, tries each provider in the order an admin set, and keeps that order across a restart', async () => {
  const { options, accounts } = await pool()
  await expect(accounts.add('Bad', '{"type":"oauth"}', 'openai-codex')).rejects.toThrow(new AccountError('invalid-credential'))
  const first = await accounts.add('Codex 1', codexLogin('codex-access-1', 'codex-refresh-1'), 'openai-codex')
  await expect(accounts.add('Again', codexLogin('codex-access-other', 'codex-refresh-1'), 'openai-codex')).rejects.toThrow(new AccountError('duplicate'))
  const second = await accounts.add('Codex 2', codexLogin('codex-access-2', 'codex-refresh-2'), 'openai-codex')
  const claude = await accounts.add('Team 2', 'sk-ant-oat-second')
  const access = async (provider: string) => {
    const credential = await accounts.store.read(provider)
    return credential?.type === 'oauth' ? credential.access : undefined
  }
  expect(await access('openai-codex')).toBe('codex-access-1')
  expect(await access('anthropic')).toBe('sk-ant-oat-first')
  expect((await accounts.store.list()).map((entry) => entry.providerId).sort()).toEqual(['anthropic', 'openai-codex'])

  await expect(accounts.reorder([second.id, claude.id])).rejects.toThrow(new AccountError('invalid-order'))
  await accounts.reorder([second.id, first.id])
  await accounts.reorder([claude.id, 'primary'])
  // a new order applies from the next request, not only once the account in use reaches its limit
  expect(await access('openai-codex')).toBe('codex-access-2')
  expect(await access('anthropic')).toBe('sk-ant-oat-second')
  await accounts.scope(async () => {
    await access('openai-codex')
    accounts.responded(accounts.current(), 429, {})
    expect(await access('openai-codex')).toBe('codex-access-1')
  })
  expect(accounts.blockedUntil('openai-codex')).toBeNull()
  expect(accounts.blockedUntil('anthropic')).toBeNull()

  const restarted = await createAccountPool(options)
  expect((await restarted.list()).map(({ label, provider }) => `${provider}:${label}`)).toEqual([
    'anthropic:Team 2', 'anthropic:Configured account', 'openai-codex:Codex 2', 'openai-codex:Codex 1'
  ])
})

it('reads an account file saved before Codex accounts as a Claude one', async () => {
  const { options } = await pool()
  await mkdir(options.dir, { recursive: true })
  await writeFile(join(options.dir, '0123456789abcdef.json'), JSON.stringify({
    label: 'Old', addedAt: 1, credential: { type: 'oauth', access: 'sk-ant-oat-old', refresh: '', expires: Date.now() + 3600_000 }
  }))
  expect((await (await createAccountPool(options)).list()).map(({ label, provider }) => `${provider}:${label}`))
    .toEqual(['anthropic:Configured account', 'anthropic:Old'])
})
