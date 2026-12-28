// Shared worlds for creators without a NAME (issue #52, approach 5). The service lends a
// guest a zone of one of the pool's NAMEs and signs their deployment there with the pool
// wallet. The guest's browser still builds and uploads it; the service never relays
// content, it only reads the entity file and decides whether to sign its id.
//
//   GET    /pool            what the pool offers and the caller's lease
//   POST   /pool/lease      lend the caller a zone (or answer the one it holds)
//   POST   /pool/sign       { entity, bytes } -> { world, entityId, authChain }
//   POST   /pool/published  { entityId }: the upload finished; the pool checks what landed
//   DELETE /pool/scene      undeploy the caller's scene and give the zone back
//
// Every pool NAME's owner shares one storage allowance across all its NAMEs, and every
// guest deploys as the same pool wallet, so most limits below are pool-wide.
import { createLock } from '../store.ts'
import { cached, createWindow } from './counters.ts'
import { checkEntity, SIGNATURE_LIFE_MS } from './entity.ts'
import type { PoolSigner } from './signer.ts'
import { openState } from './state.ts'
import type { GuestScene, Lease, Signature } from './state.ts'
import type { StandingScene, WorldsClient } from './worlds.ts'
import { contains, createZones, overlaps, parcelsOf, sameZone } from './zones.ts'
import type { Zone } from './zones.ts'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
// a guest's own upload may come out a little larger than it said (the entity file, rounding)
const DECLARED_SLACK_BYTES = 1024 * 1024
const ZONES_AT_ONCE = 4

export interface PoolLimits {
  zoneSize: number
  /** No zone comes within this many parcels of 0,0, where the NAME's own scenes are. */
  keepClear: number
  /** bevy-explorer loads the first page of /scenes only, 100 scenes. */
  leasesPerName: number
  maxSceneBytes: number
  signsPerMinute: number
  signsPerDay: number
  /** New leases one client address may take a day: wallets are free to make, addresses less so. */
  leasesPerAddressPerDay: number
  /** Leases one client address may hold at a time. */
  leasesPerAddress: number
  /** New leases the whole pool hands out an hour, so a farm of wallets cannot drain it at once. */
  leasesPerHour: number
  /** Wallets with a signed deployment not yet seen landed. Worlds holds at most 10 pending per deployer, and every guest is one deployer. */
  pendingDeploys: number
  pendingSeconds: number
  /** A lease that never got a scene goes back after this long. */
  idleLeaseHours: number
}

export const DEFAULT_POOL_LIMITS: PoolLimits = {
  zoneSize: 10,
  keepClear: 30,
  leasesPerName: 100,
  maxSceneBytes: 50 * 1024 * 1024,
  signsPerMinute: 4,
  signsPerDay: 60,
  leasesPerAddressPerDay: 3,
  leasesPerAddress: 10,
  leasesPerHour: 60,
  pendingDeploys: 8,
  pendingSeconds: 120,
  idleLeaseHours: 24
}

export interface PoolRequest {
  method: string
  path: string
  wallet: string
  /** The client address, when the service sits behind a proxy that names it. */
  ip: string | null
  body: Uint8Array
}

export interface PoolStatus {
  signer: string
  worldsContent: string
  limits: PoolLimits
  names: Array<{ name: string; owner: string | null; canDeploy: boolean | null; whitelisted: boolean; leases: number; usedSpace: number | null; allowedSpace: number | null }>
  leases: Array<{ wallet: string; name: string; zone: Zone; leasedAt: string; scene: { base: string; title: string; bytes: number; publishedAt: string } | null }>
  pending: number
  blocked: Array<{ wallet: string; reason: string; at: string }>
}

export interface PoolService {
  handle(request: PoolRequest): Promise<Response>
  status(): Promise<PoolStatus>
  /** Checks what landed for every signature that can still be used, and frees idle leases. */
  sweep(): Promise<void>
}

export interface PoolOptions {
  names: readonly string[]
  signer: PoolSigner
  worlds: WorldsClient
  worldsContent: string
  stateDir: string
  /** null: any signed-in wallet. */
  wallets: ReadonlySet<string> | null
  blocked?: ReadonlySet<string>
  /**
   * NAMEs the Worlds server exempts from the owner's storage allowance (its whitelist gives
   * them a fixed per-scene cap and no shared total). For these the pool does not gate on the
   * owner's free space — it would otherwise self-limit to the owner's on-chain allowance, which
   * the exemption makes irrelevant. The per-scene cap and leasesPerName still bound the world.
   */
  whitelisted?: readonly string[]
  limits?: Partial<PoolLimits>
  now?: () => number
  log?: (message: string) => void
}

class Refused extends Error {
  status: number
  code: string
  detail: Record<string, unknown>
  constructor(status: number, code: string, detail: Record<string, unknown> = {}) {
    super(code)
    this.status = status
    this.code = code
    this.detail = detail
  }
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers }
  })

export async function createPoolService(options: PoolOptions): Promise<PoolService> {
  const limits: PoolLimits = { ...DEFAULT_POOL_LIMITS, ...options.limits }
  const now = options.now ?? Date.now
  const log = options.log ?? (() => {})
  const { signer, worlds } = options
  const names = options.names.map((name) => name.toLowerCase())
  const whitelisted = new Set((options.whitelisted ?? []).map((name) => name.toLowerCase()))
  // A whitelisted world is exempt from the owner's allowance, so the owner's free space is not a gate.
  const quotaExempt = (name: string) => whitelisted.has(name)
  const zones = createZones(limits.zoneSize, limits.keepClear)
  const file = await openState(options.stateDir, limits.zoneSize)
  const { state } = file
  const lock = createLock()
  const signsPerMinute = createWindow(MINUTE)
  const signsPerDay = createWindow(DAY)
  const leasesPerAddress = createWindow(DAY)
  const leasesPerHour = createWindow(HOUR)
  const permissions = cached<{ owner: string; deployers: string[] | 'unrestricted' }>(10 * MINUTE, now)
  const configurations = cached<Record<string, unknown>>(10 * MINUTE, now)
  const spaces = cached<{ used: number; allowed: number }>(30_000, now)

  const blocked = (wallet: string) => options.blocked?.has(wallet) === true || state.blocked[wallet] !== undefined
  // a zone's lease, its signatures and what stands in it change under this lock only
  const inZone = <T>(name: string, zone: Zone, run: () => Promise<T>) => lock(`zone:${name}:${zone.x},${zone.y}`, run)
  const signaturesIn = (name: string, zone: Zone) => Object.values(state.signatures).filter((sign) => sign.name === name && sameZone(sign.zone, zone))
  const ours = (standing: StandingScene[], zone: Zone) =>
    standing.filter((s) => s.deployer === signer.address && s.parcels.every((parcel) => contains(zone, parcel)))
  const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
  const leasesOn = (name: string) => Object.values(state.leases).filter((lease) => lease.name === name)
  const ownerOf = async (name: string) => (await permissions(name, () => worlds.permissions(name))).owner
  const canDeploy = async (name: string) => {
    const { deployers } = await permissions(name, () => worlds.permissions(name))
    return deployers === 'unrestricted' || deployers.includes(signer.address)
  }
  // the world settings every scene of the world carries, taken from the NAME's own scenes
  const worldConfiguration = (name: string) => configurations(name, async () => {
    const own = (await worlds.firstScenes(name)).find((scene) => scene.deployer !== signer.address && scene.worldConfiguration !== null)
    return { ...(own?.worldConfiguration ?? {}), name }
  })
  // The largest upload each wallet may still be making: it keeps one scene, however many it signs.
  const uploading = () => {
    const at = now()
    const largest = new Map<string, Signature>()
    for (const sign of Object.values(state.signatures)) {
      if (sign.landed || at - sign.at > limits.pendingSeconds * 1000) continue
      if (sign.bytes >= (largest.get(sign.wallet)?.bytes ?? 0)) largest.set(sign.wallet, sign)
    }
    return largest
  }
  const freeSpace = async (owner: string, wallet?: string) => {
    const { used, allowed } = await spaces(owner, () => worlds.space(owner))
    let reserved = 0
    for (const sign of uploading().values()) if (sign.owner === owner && sign.wallet !== wallet) reserved += sign.bytes
    return allowed - used - reserved
  }

  const scene = (s: GuestScene) => ({ base: s.base, title: s.title, bytes: s.bytes, publishedAt: new Date(s.publishedAt).toISOString() })
  async function leaseView(lease: Lease) {
    return {
      world: lease.name,
      zone: lease.zone,
      maxSceneBytes: limits.maxSceneBytes,
      worldConfiguration: await worldConfiguration(lease.name),
      scene: lease.scene === null ? null : scene(lease.scene)
    }
  }

  function mustBeAllowed(wallet: string) {
    if (blocked(wallet)) throw new Refused(403, 'pool-blocked')
    if (options.wallets !== null && !options.wallets.has(wallet)) throw new Refused(403, 'pool-not-allowed')
  }

  function mustHoldLease(wallet: string): Lease {
    const lease = state.leases[wallet]
    if (lease === undefined) throw new Refused(409, 'no-lease')
    return lease
  }

  // empty on Worlds too: whatever stands there would be replaced by the first publish
  async function freeZone(name: string): Promise<Zone | null> {
    const taken = [...leasesOn(name), ...Object.values(state.signatures).filter((sign) => sign.name === name)].map(({ zone }) => zone)
    const candidates = zones.filter((zone) => !taken.some((other) => overlaps(zone, other)))
    for (let i = 0; i < candidates.length; i += ZONES_AT_ONCE) {
      const some = candidates.slice(i, i + ZONES_AT_ONCE)
      const standing = await Promise.all(some.map((zone) => worlds.scenesOn(name, parcelsOf(zone))))
      const empty = standing.findIndex((scenes) => scenes.length === 0)
      if (empty !== -1) return some[empty]
    }
    return null
  }

  // Ends a lease without a scene, unless Worlds has one the pool never saw land.
  const release = (lease: Lease) => inZone(lease.name, lease.zone, async () => {
    if (state.leases[lease.wallet] !== lease || lease.scene !== null || signaturesIn(lease.name, lease.zone).length > 0) return
    const standing = ours(await worlds.scenesOn(lease.name, parcelsOf(lease.zone)), lease.zone)
    const theirs = blocked(lease.wallet) ? undefined : standing.find((s) => s.bytes <= limits.maxSceneBytes)
    if (theirs !== undefined) {
      lease.scene = { entityId: theirs.entityId, parcels: theirs.parcels, base: theirs.parcels[0], title: '', bytes: theirs.bytes, publishedAt: now() }
    } else {
      for (const s of standing) await worlds.undeploy(lease.name, s.parcels[0])
      delete state.leases[lease.wallet]
    }
    await file.save()
  })

  async function lease(wallet: string, ip: string | null) {
    mustBeAllowed(wallet)
    return lock('leases', async () => {
      const current = state.leases[wallet]
      if (current !== undefined && !names.includes(current.name)) await release(current)
      const held = state.leases[wallet]
      if (held !== undefined) return json(200, { lease: await leaseView(held) })
      const at = now()
      if (ip !== null) {
        if (Object.values(state.leases).filter((lease) => lease.ip === ip).length >= limits.leasesPerAddress) {
          log(`Pool lease refused: one address holds ${limits.leasesPerAddress} already`)
          throw new Refused(503, 'pool-full')
        }
        const wait = leasesPerAddress.take(ip, at, limits.leasesPerAddressPerDay)
        if (wait > 0) throw new Refused(429, 'rate-limited', { retryAfter: wait })
      }
      const wait = leasesPerHour.take('pool', at, limits.leasesPerHour)
      if (wait > 0) {
        log(`Pool lease rate reached (${limits.leasesPerHour} an hour)`)
        throw new Refused(429, 'pool-busy', { retryAfter: wait })
      }
      for (const name of names) {
        if (leasesOn(name).length >= limits.leasesPerName) continue
        if (!(await canDeploy(name))) continue
        if (!quotaExempt(name) && (await freeSpace(await ownerOf(name))) < limits.maxSceneBytes) continue
        const zone = await freeZone(name)
        if (zone === null) continue
        const lease: Lease = { wallet, name, zone, ip, leasedAt: at, scene: null }
        state.leases[wallet] = lease
        await file.save()
        return json(200, { lease: await leaseView(lease) })
      }
      log('Pool is full: no NAME has a zone and room for another scene')
      throw new Refused(503, 'pool-full')
    })
  }

  async function sign(wallet: string, body: Uint8Array) {
    mustBeAllowed(wallet)
    let request: { entity?: unknown; bytes?: unknown }
    try {
      request = JSON.parse(new TextDecoder().decode(body)) as typeof request
    } catch {
      throw new Refused(400, 'invalid-json')
    }
    if (typeof request.entity !== 'string') throw new Refused(400, 'no-entity')
    const declared = request.bytes
    if (typeof declared !== 'number' || !Number.isSafeInteger(declared) || declared < 0) throw new Refused(400, 'invalid-size')
    if (declared > limits.maxSceneBytes) throw new Refused(413, 'scene-too-large', { limit: limits.maxSceneBytes })

    const { name, zone } = mustHoldLease(wallet)
    if (!names.includes(name)) throw new Refused(503, 'pool-unavailable')
    const at = now()
    for (const [window, limit] of [[signsPerMinute, limits.signsPerMinute], [signsPerDay, limits.signsPerDay]] as const) {
      const wait = window.take(wallet, at, limit)
      if (wait > 0) throw new Refused(429, 'rate-limited', { retryAfter: wait })
    }
    const owner = await ownerOf(name)
    return inZone(name, zone, () => lock(`owner:${owner}`, async () => {
      mustBeAllowed(wallet)
      const lease = mustHoldLease(wallet)
      if (lease.name !== name || !sameZone(lease.zone, zone)) throw new Refused(409, 'no-lease')

      const checked = await checkEntity(new TextEncoder().encode(request.entity as string), {
        world: name, worldConfiguration: await worldConfiguration(name)
      }, at)
      if ('error' in checked) throw new Refused(400, checked.error)
      if (!checked.parcels.every((parcel) => contains(zone, parcel))) throw new Refused(400, 'outside-zone', { zone })

      const standing = await worlds.scenesOn(name, checked.parcels)
      // never sign over a scene that is not this guest's: Worlds would replace it without a word
      if (ours(standing, zone).length < standing.length) throw new Refused(409, 'parcels-taken')
      // the scenes this one replaces give their space back
      const credited = standing.reduce((sum, s) => sum + s.bytes, 0)
      if (!quotaExempt(name) && declared > (await freeSpace(owner, wallet)) + credited) throw new Refused(507, 'pool-full')

      const others = uploading()
      others.delete(wallet)
      if (others.size >= limits.pendingDeploys) throw new Refused(429, 'pool-busy', { retryAfter: 30 })
      const { entityId, parcels, base, title, timestamp } = checked
      state.signatures[entityId] = {
        entityId, wallet, name, owner, zone, bytes: declared, parcels, base, title, at, expiresAt: timestamp + SIGNATURE_LIFE_MS, landed: false
      }
      await file.save()
      return json(200, { world: name, entityId, authChain: signer.signEntity(entityId) })
    }))
  }

  // Leaves the holder's newest scene in the zone, or nothing without a holder that may publish. Needs the zone's lock.
  async function settle(name: string, zone: Zone): Promise<void> {
    const at = now()
    const standing = ours(await worlds.scenesOn(name, parcelsOf(zone)), zone)
    const signatures = signaturesIn(name, zone)
    const holder = leasesOn(name).find((lease) => sameZone(lease.zone, zone))
    const bytesOf = new Map(standing.map((s) => [s.entityId, s.bytes]))
    let newest: Signature | undefined
    let changed = false
    for (const sign of signatures) {
      const bytes = bytesOf.get(sign.entityId)
      if (bytes === undefined) continue
      changed ||= !sign.landed
      sign.landed = true
      const recorded = holder?.scene?.entityId === sign.entityId
      if (!recorded && (bytes > limits.maxSceneBytes || bytes > sign.bytes + DECLARED_SLACK_BYTES)) {
        state.blocked[sign.wallet] ??= { reason: `declared ${sign.bytes} bytes, deployed ${bytes}`, at }
        if (holder !== undefined) holder.scene = null
        changed = true
        log(`Pool scene of ${sign.wallet} taken down: ${bytes} bytes against ${sign.bytes} declared`)
      } else if (newest === undefined || sign.at >= newest.at) {
        newest = sign
      }
    }

    const mayPublish = holder !== undefined && !blocked(holder.wallet)
    if (mayPublish && newest !== undefined && holder.scene?.entityId !== newest.entityId) {
      const { entityId, parcels, base, title } = newest
      holder.scene = { entityId, parcels, base, title, bytes: bytesOf.get(entityId) ?? 0, publishedAt: at }
      changed = true
    }
    if (changed) await file.save()

    if (!mayPublish || newest !== undefined) {
      for (const s of standing) if (s.entityId !== holder?.scene?.entityId) await worlds.undeploy(name, s.parcels[0])
    }
    const expired = signatures.filter((sign) => at > sign.expiresAt)
    for (const sign of expired) delete state.signatures[sign.entityId]
    if (expired.length > 0) await file.save()
  }

  async function published(wallet: string, body: Uint8Array) {
    let entityId: unknown
    try {
      entityId = (JSON.parse(new TextDecoder().decode(body)) as { entityId?: unknown }).entityId
    } catch {
      throw new Refused(400, 'invalid-json')
    }
    const recorded = () => {
      const current = state.leases[wallet]?.scene ?? null
      return current !== null && current.entityId === entityId ? json(200, { scene: scene(current) }) : null
    }
    const known = recorded()
    if (known !== null) return known
    const sign = typeof entityId === 'string' ? state.signatures[entityId] : undefined
    if (sign === undefined || sign.wallet !== wallet) throw new Refused(404, 'not-signed')
    await inZone(sign.name, sign.zone, () => settle(sign.name, sign.zone))
    if (sign.landed && blocked(wallet)) throw new Refused(403, 'pool-blocked')
    if (!sign.landed) {
      if (now() - sign.at <= limits.pendingSeconds * 1000) return json(202, { waiting: true })
      throw new Refused(404, 'not-deployed')
    }
    const lease = mustHoldLease(wallet)
    // landed, but a newer scene of theirs took its place
    return recorded() ?? json(200, { scene: lease.scene === null ? null : scene(lease.scene) })
  }

  async function remove(wallet: string) {
    const { name, zone } = mustHoldLease(wallet)
    return inZone(name, zone, async () => {
      const lease = mustHoldLease(wallet)
      if (lease.name !== name || !sameZone(lease.zone, zone)) throw new Refused(409, 'no-lease')
      const standing = ours(await worlds.scenesOn(name, parcelsOf(zone)), zone)
      for (const s of standing) await worlds.undeploy(name, s.parcels[0])
      delete state.leases[wallet]
      await file.save()
      return json(200, { removed: standing.length })
    })
  }

  async function route(request: PoolRequest): Promise<Response> {
    const { method, path, wallet } = request
    if (path === '/pool' && method === 'GET') {
      const lease = state.leases[wallet]
      return json(200, {
        available: !blocked(wallet) && (options.wallets === null || options.wallets.has(wallet)),
        worldsContent: options.worldsContent,
        zoneSize: lease?.zone.size ?? limits.zoneSize,
        maxSceneBytes: limits.maxSceneBytes,
        lease: lease === undefined ? null : await leaseView(lease)
      })
    }
    if (path === '/pool/lease' && method === 'POST') return lease(wallet, request.ip)
    if (path === '/pool/sign' && method === 'POST') return sign(wallet, request.body)
    if (path === '/pool/published' && method === 'POST') return published(wallet, request.body)
    if (path === '/pool/scene' && method === 'DELETE') return remove(wallet)
    return json(404, { error: 'not-found' })
  }

  return {
    async handle(request) {
      try {
        return await route(request)
      } catch (error) {
        if (error instanceof Refused) {
          const retryAfter = error.detail.retryAfter
          return json(error.status, { error: error.code, ...error.detail }, typeof retryAfter === 'number' ? { 'retry-after': String(retryAfter) } : {})
        }
        log(`Pool request failed: ${message(error)}`)
        return json(502, { error: 'worlds-unavailable' })
      }
    },
    async status() {
      return {
        signer: signer.address,
        worldsContent: options.worldsContent,
        limits,
        names: await Promise.all(names.map(async (name) => {
          const owner = await ownerOf(name).catch(() => null)
          const space = owner === null ? null : await spaces(owner, () => worlds.space(owner)).catch(() => null)
          return {
            name,
            owner,
            canDeploy: await canDeploy(name).catch(() => null),
            whitelisted: quotaExempt(name),
            leases: leasesOn(name).length,
            usedSpace: space?.used ?? null,
            allowedSpace: space?.allowed ?? null
          }
        })),
        leases: Object.values(state.leases).map((lease) => ({
          wallet: lease.wallet, name: lease.name, zone: lease.zone, leasedAt: new Date(lease.leasedAt).toISOString(),
          scene: lease.scene === null ? null : scene(lease.scene)
        })),
        pending: uploading().size,
        blocked: Object.entries(state.blocked).map(([wallet, block]) => ({ wallet, reason: block.reason, at: new Date(block.at).toISOString() }))
      }
    },
    async sweep() {
      const signed = new Map(Object.values(state.signatures).map((sign) => [`${sign.name}:${sign.zone.x},${sign.zone.y}`, sign]))
      for (const { name, zone } of signed.values()) {
        await inZone(name, zone, () => settle(name, zone)).catch((error: unknown) =>
          log(`Pool could not check ${name} ${zone.x},${zone.y}: ${message(error)}`))
      }
      const at = now()
      for (const lease of Object.values(state.leases)) {
        if (lease.scene !== null || at - lease.leasedAt < limits.idleLeaseHours * HOUR) continue
        await release(lease).catch((error: unknown) => log(`Pool could not free ${lease.name} ${lease.zone.x},${lease.zone.y}: ${message(error)}`))
      }
    }
  }
}
