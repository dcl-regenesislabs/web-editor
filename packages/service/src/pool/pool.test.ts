import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Authenticator } from '@dcl/crypto'
import type { AuthChain } from '@dcl/crypto'
import { createUnsafeIdentity } from '@dcl/crypto/dist/crypto.js'
import { afterAll, describe, expect, it } from 'vitest'
import { contentCid } from '../../../contract/src/cid.ts'
import { createRateLimiter, createUploadGate } from '../config.ts'
import type { Env } from '../config.ts'
import { handle } from '../handler.ts'
import { createLock, createMemoryStore } from '../store.ts'
import { createTestWallet } from '../testing/wallet.ts'
import { createPoolService } from './pool.ts'
import type { PoolLimits, PoolRequest } from './pool.ts'
import { createPoolSigner } from './signer.ts'
import type { StandingScene, WorldsClient } from './worlds.ts'

const NAME = 'pool.dcl.eth'
const OWNER = '0x1111111111111111111111111111111111111111'
const GUEST = '0x2222222222222222222222222222222222222222'
const OTHER = '0x3333333333333333333333333333333333333333'
const MB = 1024 * 1024
const CONFIG = { name: NAME, skyboxConfig: { fixedTime: 0 } }

// the fields these tests read; the service answers plain JSON
interface Reply {
  error?: string
  lease: { zone: { x: number; y: number }; scene: unknown }
  scene: unknown
  entityId?: string
  authChain: AuthChain
  removed?: number
}

const temp: string[] = []
afterAll(() => Promise.all(temp.map((dir) => rm(dir, { recursive: true, force: true }))))

// A Worlds server in memory: the NAME's own scene at 0,0 and whatever the pool deploys.
function fakeWorlds(signerAddress: string, allowed = 300 * MB) {
  const scenes = new Map<string, StandingScene>()
  scenes.set('owner-scene', { entityId: 'owner-scene', deployer: OWNER, parcels: ['0,0'], bytes: 10 * MB, worldConfiguration: CONFIG })
  const undeployed: string[] = []
  const worlds: WorldsClient = {
    scenesOn: async (_world, parcels) => [...scenes.values()].filter((s) => s.parcels.some((p) => parcels.includes(p))),
    firstScenes: async () => [...scenes.values()],
    permissions: async () => ({ owner: OWNER, deployers: [signerAddress] }),
    space: async () => ({ used: [...scenes.values()].reduce((sum, s) => sum + s.bytes, 0), allowed }),
    undeploy: async (_world, parcel) => {
      undeployed.push(parcel)
      for (const [id, s] of scenes) if (s.parcels.includes(parcel)) scenes.delete(id)
    }
  }
  // what POST /entities does with a deployment the pool signed: replaces what stands on its parcels
  const deploy = (entityId: string, parcels: string[], bytes: number, deployer = signerAddress) => {
    for (const [id, s] of scenes) if (s.parcels.some((p) => parcels.includes(p))) scenes.delete(id)
    scenes.set(entityId, { entityId, deployer, parcels, bytes, worldConfiguration: CONFIG })
  }
  return { worlds, scenes, deploy, undeployed }
}

async function setup(limits: Partial<PoolLimits> = {}, extra: { wallets?: ReadonlySet<string> | null; allowed?: number; whitelisted?: boolean } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'dcl-editor-pool-'))
  temp.push(dir)
  let now = Date.now()
  const signer = createPoolSigner(createUnsafeIdentity())
  const fake = fakeWorlds(signer.address, extra.allowed)
  const start = (names: string[], current: Partial<PoolLimits>) => createPoolService({
    names, signer, worlds: fake.worlds, worldsContent: 'https://worlds.test', stateDir: dir,
    wallets: extra.wallets ?? null, whitelisted: extra.whitelisted ? [NAME] : [], limits: current, now: () => now
  })
  let pool = await start([NAME], limits)
  const call = async (wallet: string, method: string, route: string, body: unknown = null, ip: string | null = '10.0.0.1') => {
    const request: PoolRequest = { method, path: route, wallet, ip, body: new TextEncoder().encode(body === null ? '' : JSON.stringify(body)) }
    const response = await pool.handle(request)
    return { status: response.status, body: (await response.json()) as Reply, headers: response.headers }
  }
  const entity = async (parcels: string[], options: { config?: Record<string, unknown>; timestamp?: number } = {}) => {
    const text = JSON.stringify({
      version: 'v3', type: 'scene', pointers: parcels, timestamp: options.timestamp ?? now, content: [],
      metadata: { display: { title: 'guest scene' }, scene: { base: parcels[0], parcels }, worldConfiguration: options.config ?? CONFIG }
    })
    return { text, entityId: await contentCid(new TextEncoder().encode(text)) }
  }
  // signs a scene on these parcels, without uploading it
  const sign = async (wallet: string, parcels: string[], bytes = MB) => {
    const { text, entityId } = await entity(parcels)
    return { entityId, ...(await call(wallet, 'POST', '/pool/sign', { entity: text, bytes })) }
  }
  return {
    signer, fake, call, entity, sign, dir,
    status: () => pool.status(),
    sweep: () => pool.sweep(),
    restart: async (names = [NAME], current = limits) => { pool = await start(names, current) },
    advance: (ms: number) => void (now += ms)
  }
}

const zoneOf = async (call: Awaited<ReturnType<typeof setup>>['call'], wallet: string, ip?: string) =>
  (await call(wallet, 'POST', '/pool/lease', null, ip)).body.lease.zone

const zoneParcels = (zone: { x: number; y: number }, ...offsets: Array<[number, number]>) => offsets.map(([dx, dy]) => `${zone.x + dx},${zone.y + dy}`)

describe('name pool', () => {
  it('lends a zone far from the NAME\'s own scenes, with the world settings the NAME uses, once per wallet', async () => {
    const { call } = await setup()
    const first = await call(GUEST, 'POST', '/pool/lease')
    expect(first.status).toBe(200)
    expect(first.body.lease).toMatchObject({ world: NAME, zone: { x: -150, y: -150, size: 10 }, worldConfiguration: CONFIG, scene: null })
    expect((await call(GUEST, 'POST', '/pool/lease')).body.lease.zone).toEqual(first.body.lease.zone)
    expect((await call(OTHER, 'POST', '/pool/lease')).body.lease.zone).toMatchObject({ x: -140, y: -150 })
  })

  it('signs an entity inside the zone, and records the scene once it landed', async () => {
    const { call, entity, fake, signer } = await setup()
    const { zone } = (await call(GUEST, 'POST', '/pool/lease')).body.lease
    const parcels = zoneParcels(zone, [0, 0], [1, 0])
    const { text, entityId } = await entity(parcels)
    const signed = await call(GUEST, 'POST', '/pool/sign', { entity: text, bytes: 2 * MB })
    expect(signed.status).toBe(200)
    expect(signed.body).toMatchObject({ world: NAME, entityId })
    const chain = signed.body.authChain
    expect(chain[0].payload.toLowerCase()).toBe(signer.address)
    expect(chain[chain.length - 1].payload).toBe(entityId)
    expect((await Authenticator.validateSignature(entityId, signed.body.authChain, null)).ok).toBe(true)

    expect((await call(GUEST, 'POST', '/pool/published', { entityId })).status).toBe(202)
    fake.deploy(entityId, parcels, 2 * MB)
    const published = await call(GUEST, 'POST', '/pool/published', { entityId })
    expect(published.status).toBe(200)
    expect(published.body.scene).toMatchObject({ base: parcels[0], bytes: 2 * MB, title: 'guest scene' })
    expect((await call(GUEST, 'GET', '/pool')).body.lease.scene).toMatchObject({ bytes: 2 * MB })
  })

  it('refuses what the entity file says rather than what the caller does', async () => {
    const { call, entity } = await setup({ signsPerMinute: 100 })
    const { zone } = (await call(GUEST, 'POST', '/pool/lease')).body.lease
    const sign = async (parcels: string[], options: Parameters<typeof entity>[1] = {}, bytes = MB) =>
      call(GUEST, 'POST', '/pool/sign', { entity: (await entity(parcels, options)).text, bytes })
    expect((await sign(['0,0'])).body.error).toBe('outside-zone')
    expect((await sign(zoneParcels(zone, [0, 0], [10, 0]))).body.error).toBe('outside-zone')
    expect((await sign(zoneParcels(zone, [0, 0]), { config: { ...CONFIG, skyboxConfig: { fixedTime: 12 } } })).body.error).toBe('world-configuration')
    expect((await sign(zoneParcels(zone, [0, 0]), { config: { name: 'other.dcl.eth' } })).body.error).toBe('wrong-world')
    expect((await sign(zoneParcels(zone, [0, 0]), { timestamp: Date.now() - 10 * 60_000 })).body.error).toBe('entity-timestamp')
    expect((await sign(['01,0'])).body.error).toBe('bad-parcel')
    const large = await sign(zoneParcels(zone, [0, 0]), {}, 51 * MB)
    expect(large).toMatchObject({ status: 413, body: { error: 'scene-too-large' } })
  })

  it('keeps one scene per guest: a scene moved within the zone replaces the last one', async () => {
    const { call, entity, fake } = await setup()
    const { zone } = (await call(GUEST, 'POST', '/pool/lease')).body.lease
    for (const parcels of [zoneParcels(zone, [0, 0]), zoneParcels(zone, [5, 5], [5, 6])]) {
      const { text, entityId } = await entity(parcels)
      expect((await call(GUEST, 'POST', '/pool/sign', { entity: text, bytes: MB })).status).toBe(200)
      fake.deploy(entityId, parcels, MB)
      expect((await call(GUEST, 'POST', '/pool/published', { entityId })).status).toBe(200)
    }
    expect([...fake.scenes.values()].map((s) => s.parcels)).toEqual([['0,0'], zoneParcels(zone, [5, 5], [5, 6])])
  })

  it('never signs over a scene that is not the guest\'s', async () => {
    const { call, entity, fake } = await setup()
    const { zone } = (await call(GUEST, 'POST', '/pool/lease')).body.lease
    const parcels = zoneParcels(zone, [0, 0])
    fake.deploy('someone-else', parcels, MB, OWNER)
    const signed = await call(GUEST, 'POST', '/pool/sign', { entity: (await entity(parcels)).text, bytes: MB })
    expect(signed).toMatchObject({ status: 409, body: { error: 'parcels-taken' } })
  })

  it('limits how often a wallet signs, and says when to come back', async () => {
    const { call, entity } = await setup({ signsPerMinute: 2 })
    const { zone } = (await call(GUEST, 'POST', '/pool/lease')).body.lease
    const body = { entity: (await entity(zoneParcels(zone, [0, 0]))).text, bytes: MB }
    expect((await call(GUEST, 'POST', '/pool/sign', body)).status).toBe(200)
    expect((await call(GUEST, 'POST', '/pool/sign', body)).status).toBe(200)
    const third = await call(GUEST, 'POST', '/pool/sign', body)
    expect(third).toMatchObject({ status: 429, body: { error: 'rate-limited' } })
    expect(Number(third.headers.get('retry-after'))).toBeGreaterThan(0)
  })

  it('holds back signatures while Worlds has as many pool uploads pending as it takes', async () => {
    const { call, entity, advance } = await setup({ pendingDeploys: 1, pendingSeconds: 60 })
    const guest = (await call(GUEST, 'POST', '/pool/lease')).body.lease.zone
    const other = (await call(OTHER, 'POST', '/pool/lease')).body.lease.zone
    expect((await call(GUEST, 'POST', '/pool/sign', { entity: (await entity(zoneParcels(guest, [0, 0]))).text, bytes: MB })).status).toBe(200)
    const busy = await call(OTHER, 'POST', '/pool/sign', { entity: (await entity(zoneParcels(other, [0, 0]))).text, bytes: MB })
    expect(busy).toMatchObject({ status: 429, body: { error: 'pool-busy' } })
    advance(61_000)
    expect((await call(OTHER, 'POST', '/pool/sign', { entity: (await entity(zoneParcels(other, [0, 0]))).text, bytes: MB })).status).toBe(200)
  })

  it('takes down a scene larger than the guest said, and blocks the wallet', async () => {
    const { call, entity, fake, status } = await setup()
    const { zone } = (await call(GUEST, 'POST', '/pool/lease')).body.lease
    const parcels = zoneParcels(zone, [0, 0])
    const { text, entityId } = await entity(parcels)
    expect((await call(GUEST, 'POST', '/pool/sign', { entity: text, bytes: MB })).status).toBe(200)
    fake.deploy(entityId, parcels, 40 * MB)
    expect((await call(GUEST, 'POST', '/pool/published', { entityId })).body.error).toBe('pool-blocked')
    expect(fake.undeployed).toEqual([parcels[0]])
    expect((await call(GUEST, 'POST', '/pool/sign', { entity: text, bytes: MB })).body.error).toBe('pool-blocked')
    expect((await status()).blocked).toEqual([expect.objectContaining({ wallet: GUEST })])
  })

  it('keeps a lease to the wallets allowed, and new leases to a few per address', async () => {
    const allowed = await setup({}, { wallets: new Set([GUEST]) })
    expect((await allowed.call(OTHER, 'POST', '/pool/lease')).body.error).toBe('pool-not-allowed')

    const { call } = await setup({ leasesPerAddressPerDay: 2 })
    const wallets = ['0x4444444444444444444444444444444444444444', '0x5555555555555555555555555555555555555555', '0x6666666666666666666666666666666666666666']
    expect((await call(wallets[0], 'POST', '/pool/lease')).status).toBe(200)
    expect((await call(wallets[1], 'POST', '/pool/lease')).status).toBe(200)
    expect((await call(wallets[2], 'POST', '/pool/lease')).status).toBe(429)
    expect((await call(wallets[2], 'POST', '/pool/lease', null, '10.0.0.2')).status).toBe(200)
  })

  it('says the pool is full when the owner has no room for another scene', async () => {
    const { call } = await setup({}, { allowed: 50 * MB })
    expect((await call(GUEST, 'POST', '/pool/lease')).body.error).toBe('pool-full')
  })

  it('ignores the owner allowance for a whitelisted NAME (the Worlds whitelist exempts it)', async () => {
    // owner allowance (20 MB, 10 used) leaves 10 MB free: a non-whitelisted NAME would refuse
    // both the lease (free < maxSceneBytes) and a 40 MB sign (free + credited < declared).
    const { call, entity } = await setup({}, { allowed: 20 * MB, whitelisted: true })
    const leased = await call(GUEST, 'POST', '/pool/lease')
    expect(leased.status).toBe(200)
    const parcels = zoneParcels(leased.body.lease.zone, [0, 0])
    const big = await entity(parcels)
    const signed = await call(GUEST, 'POST', '/pool/sign', { entity: big.text, bytes: 40 * MB })
    expect(signed.status).toBe(200)
    expect(signed.body.entityId).toBe(big.entityId)
  })

  it('removes the guest\'s scene and gives the zone back', async () => {
    const { call, entity, fake } = await setup()
    const { zone } = (await call(GUEST, 'POST', '/pool/lease')).body.lease
    const parcels = zoneParcels(zone, [0, 0])
    const { text, entityId } = await entity(parcels)
    await call(GUEST, 'POST', '/pool/sign', { entity: text, bytes: MB })
    fake.deploy(entityId, parcels, MB)
    expect((await call(GUEST, 'DELETE', '/pool/scene')).body).toEqual({ removed: 1 })
    expect(fake.scenes.has(entityId)).toBe(false)
    expect(fake.scenes.has('owner-scene')).toBe(true)
    expect((await call(GUEST, 'GET', '/pool')).body.lease).toBeNull()
  })

  it('remembers leases across restarts and frees the ones that never got a scene', async () => {
    const first = await setup({ idleLeaseHours: 1 })
    await first.call(GUEST, 'POST', '/pool/lease')
    const again = await createPoolService({
      names: [NAME], signer: first.signer, worlds: first.fake.worlds, worldsContent: 'https://worlds.test', stateDir: first.dir,
      wallets: null, limits: { idleLeaseHours: 1 }, now: () => Date.now() + 2 * 3_600_000
    })
    expect((await again.status()).leases).toHaveLength(1)
    await again.sweep()
    expect((await again.status()).leases).toHaveLength(0)
  })

  it('takes down an oversized scene however late it is uploaded, and again when it is uploaded again after a restart', async () => {
    const { call, sign, fake, sweep, advance, restart, status } = await setup()
    const parcels = zoneParcels(await zoneOf(call, GUEST), [0, 0])
    const { entityId } = await sign(GUEST, parcels)
    advance(4 * 60_000)
    await sweep()
    fake.deploy(entityId, parcels, 40 * MB)
    await sweep()
    expect(fake.scenes.has(entityId)).toBe(false)
    expect((await status()).blocked).toHaveLength(1)

    await restart()
    fake.deploy(entityId, parcels, 40 * MB)
    await sweep()
    expect(fake.scenes.has(entityId)).toBe(false)
  })

  it('lends a returned zone again only once no signature for it can be used, and removes what lands there meanwhile', async () => {
    const { call, sign, fake, sweep, advance } = await setup()
    const zone = await zoneOf(call, GUEST)
    const parcels = zoneParcels(zone, [0, 0])
    const { entityId } = await sign(GUEST, parcels)
    expect((await call(GUEST, 'DELETE', '/pool/scene')).status).toBe(200)
    expect(await zoneOf(call, OTHER)).not.toEqual(zone)
    fake.deploy(entityId, parcels, MB)
    await sweep()
    expect(fake.scenes.has(entityId)).toBe(false)
    advance(20 * 60_000)
    await sweep()
    expect(await zoneOf(call, GUEST)).toEqual(zone)
  })

  it('leaves nothing of a wallet it blocks: neither the earlier scene nor one signed before the block', async () => {
    const { call, sign, fake, sweep } = await setup()
    const zone = await zoneOf(call, GUEST)
    const [first, large, last] = [zoneParcels(zone, [0, 0]), zoneParcels(zone, [1, 0]), zoneParcels(zone, [2, 0])]
    const signed = [await sign(GUEST, first), await sign(GUEST, large), await sign(GUEST, last)]
    fake.deploy(signed[0].entityId, first, MB)
    await call(GUEST, 'POST', '/pool/published', { entityId: signed[0].entityId })
    fake.deploy(signed[1].entityId, large, 40 * MB)
    expect((await call(GUEST, 'POST', '/pool/published', { entityId: signed[1].entityId })).status).toBe(403)
    fake.deploy(signed[2].entityId, last, MB)
    await sweep()
    expect([...fake.scenes.keys()]).toEqual(['owner-scene'])
  })

  it('keeps the newest scene when the sweep finds an earlier one still standing beside it', async () => {
    const { call, sign, fake, sweep, advance } = await setup()
    const zone = await zoneOf(call, GUEST)
    const ids: string[] = []
    for (const parcels of [zoneParcels(zone, [0, 0]), zoneParcels(zone, [5, 5])]) {
      const { entityId } = await sign(GUEST, parcels)
      fake.deploy(entityId, parcels, MB)
      ids.push(entityId)
      advance(1000)
    }
    await sweep()
    expect([...fake.scenes.keys()]).toEqual(['owner-scene', ids[1]])
  })

  it('keeps an idle lease whose zone turns out to have a scene', async () => {
    const { call, fake, sweep, advance } = await setup({ idleLeaseHours: 1 })
    const parcels = zoneParcels(await zoneOf(call, GUEST), [0, 0])
    fake.deploy('landed-unseen', parcels, MB)
    advance(2 * 3_600_000)
    await sweep()
    expect(fake.scenes.has('landed-unseen')).toBe(true)
    expect((await call(GUEST, 'GET', '/pool')).body.lease.scene).toMatchObject({ base: parcels[0], bytes: MB })
  })

  it('lends a clean zone however many before it have scenes left in them', async () => {
    const { call, fake } = await setup()
    for (let i = 0; i < 7; i++) fake.deploy(`left-${i}`, [`${-150 + i * 10},-150`], MB)
    expect(await zoneOf(call, GUEST)).toMatchObject({ x: -80, y: -150 })
  })

  it('gives a zone back once when asked twice at the same time', async () => {
    const { call } = await setup()
    await zoneOf(call, GUEST)
    const answers = await Promise.all([call(GUEST, 'DELETE', '/pool/scene'), call(GUEST, 'DELETE', '/pool/scene')])
    expect(answers.map((answer) => answer.status)).toEqual([200, 409])
  })

  it('counts a wallet\'s unused signatures as one upload and one scene\'s space', async () => {
    const { call, sign } = await setup({ pendingDeploys: 2 }, { allowed: 130 * MB })
    const guest = await zoneOf(call, GUEST)
    const other = await zoneOf(call, OTHER)
    for (const x of [0, 1, 2]) expect((await sign(GUEST, zoneParcels(guest, [x, 0]), 50 * MB)).status).toBe(200)
    expect((await sign(OTHER, zoneParcels(other, [0, 0]), 50 * MB)).status).toBe(200)
  })

  it('keeps a guest in the zone it was lent when the zone size changes', async () => {
    const { call, sign, restart } = await setup()
    const zone = await zoneOf(call, GUEST)
    await zoneOf(call, OTHER)
    await restart([NAME], { zoneSize: 20 })
    expect((await sign(GUEST, zoneParcels(zone, [10, 0]))).body.error).toBe('outside-zone')
    expect(await zoneOf(call, '0x4444444444444444444444444444444444444444')).toMatchObject({ x: -130, y: -150, size: 20 })
  })

  it('goes on with the leases a file from before signatures and zone sizes holds', async () => {
    const { call, sign, fake, sweep, restart, dir } = await setup({ idleLeaseHours: 1 })
    const scene = { entityId: 'live', parcels: ['-150,-150'], base: '-150,-150', title: 'live', bytes: MB, publishedAt: 0 }
    const lease = (wallet: string, x: number, standing: unknown) => ({ wallet, name: NAME, zone: { x, y: -150 }, ip: null, leasedAt: 0, scene: standing })
    await writeFile(path.join(dir, 'pool.json'), JSON.stringify({ leases: { [GUEST]: lease(GUEST, -150, scene), [OTHER]: lease(OTHER, -140, null) }, blocked: {} }))
    fake.deploy('live', scene.parcels, MB)
    await restart()
    await sweep()
    expect(fake.scenes.has('live')).toBe(true)
    expect((await call(GUEST, 'GET', '/pool')).body.lease).toMatchObject({ zone: { x: -150, y: -150, size: 10 }, scene: { title: 'live' } })
    expect((await call(OTHER, 'GET', '/pool')).body.lease).toBeNull()
    expect((await sign(GUEST, scene.parcels)).status).toBe(200)
  })

  it('does not sign for a NAME taken out of the pool', async () => {
    const { call, sign, restart } = await setup()
    const zone = await zoneOf(call, GUEST)
    await restart(['another.dcl.eth'])
    expect((await sign(GUEST, zoneParcels(zone, [0, 0]))).body.error).toBe('pool-unavailable')
  })

  it('limits the zones one address holds at a time', async () => {
    const { call, advance } = await setup({ leasesPerAddress: 2 })
    await zoneOf(call, GUEST)
    await zoneOf(call, OTHER)
    advance(25 * 3_600_000)
    const third = '0x4444444444444444444444444444444444444444'
    expect((await call(third, 'POST', '/pool/lease')).body.error).toBe('pool-full')
    expect((await call(third, 'POST', '/pool/lease', null, '10.0.0.2')).status).toBe(200)
  })
})

describe('the pool routes', () => {
  const ORIGIN = 'http://localhost:5230'
  const env = (pool?: Env['pool']): Env => ({
    store: createMemoryStore(), allowedOrigins: [ORIGIN], ticketSecret: 'test-secret-test-secret-test-secret',
    rateLimiter: createRateLimiter(), uploads: createUploadGate(), lock: createLock(), pool, clientIpHeader: 'x-real-ip'
  })

  it('takes the signed wallet and the proxy\'s client address, and answers 503 while the pool is off', async () => {
    const seen: PoolRequest[] = []
    const pool = { handle: async (request: PoolRequest) => { seen.push(request); return Response.json({ ok: true }) }, status: async () => { throw new Error('unused') }, sweep: async () => {} }
    const wallet = await createTestWallet({ origin: ORIGIN })
    const request = () => new Request('http://storage.test/pool/lease', {
      method: 'POST', headers: { ...wallet.headers('POST', 'http://storage.test/pool/lease') }
    })
    // the client address is parsed upstream (src/client-ip.ts) and reaches handle() as `client`
    expect((await handle(request(), env(pool), '203.0.113.9')).status).toBe(200)
    expect(seen[0]).toMatchObject({ method: 'POST', path: '/pool/lease', wallet: wallet.address, ip: '203.0.113.9' })
    expect((await handle(request(), env(), '203.0.113.9')).status).toBe(503)
    expect((await handle(new Request('http://storage.test/pool', { headers: { origin: ORIGIN } }), env(pool))).status).toBe(401)
  })
})
