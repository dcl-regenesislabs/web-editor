// What the pool remembers across restarts: who holds which zone, the scene standing in
// it, the signatures that can still be used, and who is blocked. Worlds records the pool
// wallet as the deployer of every guest scene, so this file is the only place that knows
// whose a scene is.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Zone } from './zones.ts'

export interface GuestScene {
  entityId: string
  parcels: string[]
  base: string
  title: string
  bytes: number
  publishedAt: number
}

export interface Lease {
  wallet: string
  name: string
  zone: Zone
  /** The client address that asked for it, when the service knows it. */
  ip: string | null
  leasedAt: number
  scene: GuestScene | null
}

export interface Block {
  reason: string
  at: number
}

/** A signature the pool gave out: Worlds takes its upload, any number of times, until it expires. */
export interface Signature {
  entityId: string
  wallet: string
  name: string
  owner: string
  zone: Zone
  /** What the guest said the scene weighs. */
  bytes: number
  parcels: string[]
  base: string
  title: string
  at: number
  expiresAt: number
  landed: boolean
}

export interface PoolState {
  leases: Record<string, Lease>
  blocked: Record<string, Block>
  /** By entity id. */
  signatures: Record<string, Signature>
}

export interface StateFile {
  state: PoolState
  /** Writes the current state; calls made while a write runs are folded into the next one. */
  save(): Promise<void>
}

export async function openState(dir: string, zoneSize: number): Promise<StateFile> {
  const file = join(dir, 'pool.json')
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const state: PoolState = { leases: {}, blocked: {}, signatures: {} }
  try {
    Object.assign(state, JSON.parse(await readFile(file, 'utf8')))
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  // leases written before zones carried their size
  const unsized = Object.values(state.leases).filter((lease) => (lease.zone as Partial<Zone>).size === undefined)
  for (const lease of unsized) lease.zone.size = zoneSize
  let writing: Promise<void> | null = null
  let again = false
  const write = async (): Promise<void> => {
    do {
      again = false
      await writeFile(`${file}.tmp`, JSON.stringify(state), { mode: 0o600 })
      await rename(`${file}.tmp`, file)
    } while (again)
  }
  const save = (): Promise<void> => {
    if (writing !== null) {
      again = true
      return writing
    }
    writing = write().finally(() => { writing = null })
    return writing
  }
  if (unsized.length > 0) await save()
  return { state, save }
}
