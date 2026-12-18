import { once } from 'node:events'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { ModelRuntime } from '@earendil-works/pi-coding-agent'
import { fauxAssistantMessage, fauxProvider, fauxToolCall } from '@earendil-works/pi-ai'
import type { FauxResponseFactory, FauxResponseStep } from '@earendil-works/pi-ai'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AssistantServerMessage, BrowserToolCall } from '../../contract/src/assistant.ts'
import { ASSISTANT_PROTOCOL, ASSISTANT_TICKET_PREFIX } from '../../contract/src/assistant.ts'
import { rawCid } from '../../contract/src/cid.ts'
import { PHONE_TUNNEL_PROTOCOL, PHONE_TUNNEL_TICKET_PREFIX } from '../../contract/src/phone-tunnel.ts'
import { createConfigComponent } from '@well-known-components/env-config-provider'
import { CODE_REVIEW_PROMPT, REVIEW_FLOOR_CHARS } from './ai/code-review.ts'
import type { ReviewRecord } from './ai/code-review-turn.ts'
import type { TurnRecord } from './ai/session-log.ts'
import { initComponents } from './components.ts'
import { createMemoryStore } from './store.ts'
import { createTestService, TEST_ORIGIN } from './testing/components.ts'
import { createTestWallet } from './testing/wallet.ts'

const cleanup: Array<() => Promise<void>> = []
afterEach(async () => {
  vi.unstubAllEnvs()
  for (const stop of cleanup.splice(0).reverse()) await stop()
})

const asks = (name: string, args: Parameters<typeof fauxToolCall>[1]) => fauxAssistantMessage(fauxToolCall(name, args), { stopReason: 'toolUse' })

/** The one turn a session log under `sessions` kept, once it is written: the log writes it after the turn is done, the transcript last. */
const loggedTurn = (sessions: string) => vi.waitFor(async () => {
  const files = await readdir(sessions, { recursive: true })
  const turns = files.find((file) => file.endsWith('turns.jsonl'))
  const transcript = files.find((file) => file.endsWith('session.jsonl'))
  if (turns === undefined || transcript === undefined || !(await readFile(join(sessions, transcript), 'utf8')).endsWith('\n')) {
    throw new Error('The session log is still writing the turn')
  }
  return JSON.parse(await readFile(join(sessions, turns), 'utf8')) as TurnRecord
}, { timeout: 5_000 })

/**
 * One turn of the assistant the configuration starts, on a scripted model, that writes enough scene code for a review and builds it clean:
 * the review's requests, whether the chat showed its reads and, with a session log, the review it kept.
 */
async function reviewedTurn(vars: Record<string, string>) {
  const dir = await mkdtemp(join(tmpdir(), 'dcl-review-config-'))
  cleanup.push(() => rm(dir, { recursive: true, force: true }))
  const faux = fauxProvider({ provider: 'anthropic', models: [{ id: 'test', input: ['text'], contextWindow: 200_000, maxTokens: 1024 }] })
  const create = ModelRuntime.create.bind(ModelRuntime)
  const runtime = vi.spyOn(ModelRuntime, 'create').mockImplementation(async (options) => {
    const created = await create(options)
    const auth = created.getProvider('anthropic')?.auth
    if (auth === undefined) throw new Error('Missing synthetic OAuth provider')
    created.registerNativeProvider({ ...faux.provider, auth })
    return created
  })
  cleanup.push(async () => { runtime.mockRestore() })
  let requests = 0
  let asked = () => {}
  const reviewAsked = new Promise<void>((resolve) => { asked = resolve })
  const steps: FauxResponseStep[] = [
    asks('write_file', { path: 'src/game.ts', content: '// '.padEnd(REVIEW_FLOOR_CHARS, 'chop, cook and plate ') + '\nlet served = 0\n', revision: null }),
    asks('build', {}),
    // the turn's end cuts off a review still reading: the reply waits for its request, or 2 s for none
    async () => {
      await Promise.race([reviewAsked, new Promise((resolve) => setTimeout(resolve, 2_000))])
      return fauxAssistantMessage('Built.')
    }
  ]
  faux.setResponses(Array.from({ length: steps.length + 2 }, (): FauxResponseFactory => (context, options, state, model) => {
    if (context.messages.some((message) => message.role === 'system' && message.content === CODE_REVIEW_PROMPT)) {
      requests++
      asked()
      return fauxAssistantMessage('CHECKED: none')
    }
    const next = steps.shift() ?? fauxAssistantMessage('Nothing more.')
    return typeof next === 'function' ? next(context, options, state, model) : next
  }))
  const program = await createTestService({
    vars: { AI_AUTH_PATH: join(dir, '.auth.json'), ANTHROPIC_OAUTH_SETUP_TOKEN: 'sk-ant-oat-synthetic-test-token', AI_MODEL: 'test', ...vars }
  })
  cleanup.push(program.stop)
  const wallet = await createTestWallet({ origin: TEST_ORIGIN })
  const { token } = await (await wallet.signedFetch(program.base + '/assistant/connect', { method: 'POST' })).json() as { token: string }
  const ws = new WebSocket(program.base.replace('http:', 'ws:') + '/assistant/socket', [ASSISTANT_PROTOCOL, ASSISTANT_TICKET_PREFIX + token], { origin: TEST_ORIGIN })
  const ready = once(ws, 'message')
  await once(ws, 'open')
  await ready
  let reads = 0
  const done = new Promise<void>((resolve, reject) => ws.on('message', (raw) => {
    const message = JSON.parse(raw.toString()) as AssistantServerMessage
    if (message.kind === 'failure') reject(new Error(message.message))
    if (message.kind === 'event' && message.event.kind === 'done') resolve()
    if (message.kind !== 'call') return
    if (message.label === 'Reviewing the code') reads++
    ws.send(JSON.stringify({ kind: 'result', turnId: message.turnId, callId: message.callId, ok: true, text: '{"ok":true}' }))
  }))
  ws.send(JSON.stringify({ kind: 'prompt', turnId: 'turn', projectId: 'proof', params: { provider: 'claude', text: 'Build a kitchen game' } }))
  await done
  ws.close()
  return { requests, shown: reads > 0, ...vars.ASSISTANT_SESSION_LOG === '1' ? { kept: (await loggedTurn(join(dir, 'sessions'))).review } : {} }
}

describe('component service', () => {
  it('names the release it runs on /health, so a deploy can be checked', async () => {
    for (const name of ['DCL_SCENE_KIT', 'DCL_MODEL_STUDIO', 'DCL_FAST_MODELS', 'DCL_FAST_COORDINATOR']) vi.stubEnv(name, '')
    const { base, stop } = await createTestService({ vars: { SERVICE_VERSION: 'v9.9.9' } })
    cleanup.push(stop)
    expect(await (await fetch(base + '/health')).json()).toEqual({ ok: true, version: 'v9.9.9', flags: [] })
    vi.stubEnv('DCL_SCENE_KIT', '1')
    vi.stubEnv('DCL_FAST_MODELS', '1')
    expect(await (await fetch(base + '/health')).json()).toMatchObject({ flags: ['DCL_SCENE_KIT', 'DCL_FAST_MODELS'] })
  })

  it('offers all three Astra versions to admins through the thumbnail login and hides them from creators', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'dcl-astra-'))
    cleanup.push(() => rm(dir, { recursive: true, force: true }))
    const imageAuth = join(dir, 'images.json')
    const codex = { type: 'oauth', access: 'synthetic', refresh: 'synthetic', expires: Date.now() + 3_600_000 }
    await writeFile(imageAuth, JSON.stringify({ 'openai-codex': codex }))
    const program = await createTestService({ vars: {
      ADMIN_LOCAL: '1', AI_AUTH_PATH: join(dir, 'chat.json'), ANTHROPIC_OAUTH_SETUP_TOKEN: 'sk-ant-oat-synthetic-test-token', AI_IMAGE_AUTH_PATH: imageAuth
    } })
    cleanup.push(program.stop)
    const status = await fetch(program.base + '/admin/api/status')
    expect(await status.json()).toMatchObject({
      model: {
        current: 'gpt-6.3-astra', pinned: false,
        options: expect.arrayContaining(['gpt-6-astra', 'gpt-6.2-astra', 'gpt-6.3-astra'].map((id) => ({ provider: 'codex', id, signedIn: true })))
      }
    })
    for (const model of ['gpt-6-astra', 'gpt-6.3-astra']) {
      const changed = await fetch(program.base + '/admin/api/model', {
        method: 'POST', headers: { origin: program.origin, 'content-type': 'application/json' }, body: JSON.stringify({ model })
      })
      expect(await changed.json()).toEqual({ current: model })
    }
    const wallet = await createTestWallet({ origin: TEST_ORIGIN })
    const response = await wallet.signedFetch(program.base + '/assistant/providers')
    expect(await response.json()).toMatchObject([{ label: 'Assistant', available: true, models: ['default'], defaultModel: 'default' }])
  })

  it('serves signed storage with its prefix, CORS, binary bodies, health probes and metrics', async () => {
    const { base, origin, stop } = await createTestService()
    cleanup.push(stop)
    const wallet = await createTestWallet({ origin: TEST_ORIGIN })
    for (const path of ['/health/live', '/health/startup', '/health/ready', '/svc/health']) {
      expect((await fetch(origin + path)).status).toBe(200)
    }
    expect((await fetch(base + '/projects')).status).toBe(401)
    expect((await fetch(origin + '/projects')).status).toBe(404)
    expect((await wallet.signedFetch(base + '/assistant/providers')).status).toBe(503)
    const preflight = await fetch(base + '/projects/proof/manifest', {
      method: 'OPTIONS',
      headers: {
        origin: TEST_ORIGIN, 'access-control-request-method': 'PUT',
        'access-control-request-headers': 'content-type,x-identity-timestamp,x-identity-auth-chain-0,x-identity-metadata'
      }
    })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe(TEST_ORIGIN)
    expect((await fetch(base + '/health', { headers: { origin: 'http://foreign.local' } })).status).toBe(403)

    const bytes = new Uint8Array([0, 255, 31, 128, 10, 13])
    const hash = await rawCid(bytes)
    const uploadRequest = await wallet.signedFetch(base + '/projects/proof/uploads', {
      method: 'POST', body: JSON.stringify({ files: [{ hash, size: bytes.length }] })
    })
    expect(uploadRequest.status).toBe(200)
    const { uploads } = await uploadRequest.json() as { uploads: Array<{ url: string }> }
    expect(uploads[0].url).toContain(base + '/blobs/')
    const upload = await fetch(uploads[0].url, { method: 'PUT', body: bytes })
    expect(upload.status).toBe(201)
    const manifest = await wallet.signedFetch(base + '/projects/proof/manifest', {
      method: 'PUT',
      body: JSON.stringify({ name: 'Proof', baseVersion: null, files: { 'image.png': { hash, size: bytes.length } } })
    })
    expect(manifest.status).toBe(200)
    expect(manifest.headers.get('access-control-allow-origin')).toBe(TEST_ORIGIN)
    const downloaded = await wallet.signedFetch(base + '/projects/proof/files/' + hash)
    expect(downloaded.headers.get('content-type')).toBe('application/octet-stream')
    expect(new Uint8Array(await downloaded.arrayBuffer())).toEqual(bytes)
    const metrics = await (await fetch(origin + '/metrics')).text()
    expect(metrics).toContain('handler="/svc/projects/:id/manifest",code="200"')
    expect(metrics).not.toContain('handler="/svc/projects/proof')
    expect(metrics).not.toContain(hash)
  })

  it('refuses to start in production without PUBLIC_URL or a metrics token', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    const start = (vars: Record<string, string>) => initComponents({
      store: createMemoryStore(),
      config: createConfigComponent({ ALLOWED_ORIGINS: TEST_ORIGIN, TICKET_SECRET: 'test-secret-test-secret-test-secret', ...vars })
    })
    try {
      await expect(start({ WKC_METRICS_BEARER_TOKEN: 'token' })).rejects.toThrow('PUBLIC_URL')
      await expect(start({ PUBLIC_URL: 'https://service.example' })).rejects.toThrow('WKC_METRICS_BEARER_TOKEN')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it.each([
    [{ STORAGE_WALLETS: '' }, 'STORAGE_WALLETS'],
    [{ STORAGE_WALLETS: 'not-a-wallet' }, 'STORAGE_WALLETS'],
    [{ PUBLIC_URL: 'http://service.example' }, 'HTTPS'],
    [{ PUBLIC_URL: 'https://service.example/incorrect' }, 'BASE_PATH'],
    [{ ALLOWED_ORIGINS: 'http://editor.example' }, 'HTTPS'],
    [{ AI_AUTH_PATH: '/synthetic-storage/.assistant/.auth.json' }, 'outside STORAGE_DIR'],
    [{ AI_IMAGE_AUTH_PATH: '/synthetic-storage/.assistant/image-auth.json' }, 'AI_IMAGE_AUTH_PATH must be outside']
  ] as const)('rejects unsafe production configuration %j', async (vars, message) => {
    vi.stubEnv('NODE_ENV', 'production')
    try {
      await expect(initComponents({ store: createMemoryStore(), config: createConfigComponent({
        ALLOWED_ORIGINS: 'https://editor.example', PUBLIC_URL: 'https://service.example',
        TICKET_SECRET: 'synthetic-test-secret-synthetic-test-secret', WKC_METRICS_BEARER_TOKEN: 'synthetic-metrics',
        STORAGE_WALLETS: '*', ASSISTANT_WALLETS: '0x0000000000000000000000000000000000000001',
        STORAGE_DIR: '/synthetic-storage', ...vars
      }) })).rejects.toThrow(message)
    } finally { vi.unstubAllEnvs() }
  })

  it('refuses a shadow code review where no session log would keep what it finds', async () => {
    await expect(initComponents({ store: createMemoryStore(), config: createConfigComponent({
      HTTP_SERVER_HOST: '127.0.0.1', HTTP_SERVER_PORT: '0', ALLOWED_ORIGINS: TEST_ORIGIN, TICKET_SECRET: 'test-secret-test-secret-test-secret',
      ASSISTANT_CODE_REVIEW: 'shadow'
    }) })).rejects.toThrow('ASSISTANT_SESSION_LOG=1')
  })

  it.each<{ log: string; vars: Record<string, string>; reviewed: number; kept?: Partial<ReviewRecord> }>([
    { log: 'unset', vars: {}, reviewed: 0 },
    { log: 'on', vars: { ASSISTANT_SESSION_LOG: '1' }, reviewed: 1, kept: { mode: 'shadow', outcome: 'done' } }
  ])('reviews a turn\'s code by default only where the session log keeps the findings: ASSISTANT_SESSION_LOG $log', async ({ vars, reviewed, kept }) => {
    expect(await reviewedTurn(vars)).toEqual({ requests: reviewed, shown: reviewed > 0, ...kept === undefined ? {} : { kept: expect.objectContaining(kept) } })
  }, 20_000)

  it('refuses to start an assistant in production that no wallet list limits', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    try {
      await expect(initComponents({ store: createMemoryStore(), config: createConfigComponent({
        ALLOWED_ORIGINS: 'https://editor.example', PUBLIC_URL: 'https://service.example',
        TICKET_SECRET: 'synthetic-test-secret-synthetic-test-secret', WKC_METRICS_BEARER_TOKEN: 'synthetic-metrics',
        STORAGE_WALLETS: '*', STORAGE_DIR: '/synthetic-storage', AI_AUTH_PATH: '/synthetic-secrets/.auth.json'
      }) })).rejects.toThrow('ASSISTANT_WALLETS must list')
    } finally { vi.unstubAllEnvs() }
  })

  it('opens a phone tunnel only for a signed ticket, answering the protocol the tab asked for', async () => {
    const { base, stop } = await createTestService()
    cleanup.push(stop)
    expect((await fetch(base + '/tunnel/connect', { method: 'POST' })).status).toBe(401)
    const wallet = await createTestWallet({ origin: TEST_ORIGIN })
    const { token } = await (await wallet.signedFetch(base + '/tunnel/connect', { method: 'POST' })).json() as { token: string }
    const ws = new WebSocket(base.replace('http:', 'ws:') + '/tunnel/socket', [PHONE_TUNNEL_PROTOCOL, PHONE_TUNNEL_TICKET_PREFIX + token], { origin: TEST_ORIGIN })
    const [opened] = await once(ws, 'message')
    expect(ws.protocol).toBe(PHONE_TUNNEL_PROTOCOL)
    expect(JSON.parse(String(opened))).toMatchObject({ kind: 'opened', realm: expect.stringMatching(/\/t\/[0-9a-f]{48}$/) })
    ws.close()
    await once(ws, 'close')
  })

  it('stops an active browser tool call and disposes the agent before closing the listener', async () => {
    const abort = vi.fn(async () => {})
    const dispose = vi.fn()
    const program = await createTestService({
      agentFactory: {
        providers: async () => [],
        create: async (_params, call) => ({
          prompt: async () => { await call('read_file', { path: 'src/index.ts' }) },
          abort, dispose, snapshot: () => [], takeUsage: () => ({ cost: 0 })
        })
      }
    })
    let stopped = false
    cleanup.push(async () => { if (!stopped) await program.stop() })
    const wallet = await createTestWallet({ origin: TEST_ORIGIN })
    const { token } = await (await wallet.signedFetch(program.base + '/assistant/connect', { method: 'POST' })).json() as { token: string }
    const ws = new WebSocket(program.base.replace('http:', 'ws:') + '/assistant/socket', [ASSISTANT_PROTOCOL, ASSISTANT_TICKET_PREFIX + token], { origin: TEST_ORIGIN })
    const ready = once(ws, 'message')
    await once(ws, 'open')
    await ready
    const requested = new Promise<BrowserToolCall>((resolve) => {
      ws.on('message', (raw) => {
        const message = JSON.parse(raw.toString()) as BrowserToolCall
        if (message.kind === 'call') resolve(message)
      })
    })
    ws.send(JSON.stringify({ kind: 'prompt', turnId: 'turn', projectId: 'proof', params: { provider: 'claude', text: 'Read' } }))
    await requested
    const closed = once(ws, 'close')
    await program.stop()
    stopped = true
    await closed
    expect(abort).toHaveBeenCalledOnce()
    expect(dispose).toHaveBeenCalledOnce()
    expect(program.server.listening).toBe(false)
  })
})
