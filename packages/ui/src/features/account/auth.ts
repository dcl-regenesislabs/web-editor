// The account the editor acts as: the hosting page's session. The editor shows it;
// it never signs in or out.
import { useEffect, useSyncExternalStore } from 'react'

type HostIdentity = () => { address: string | null; isGuest: boolean }
let hostIdentity: HostIdentity | null = null

function hostWallet(): string | null {
  const id = hostIdentity?.()
  return id === undefined || id.isGuest || id.address === null ? null : id.address.toLowerCase()
}

export function setHostIdentity(read: HostIdentity | null): void {
  hostIdentity = read
  syncHostIdentity()
}

function syncHostIdentity(): void {
  const wallet = hostWallet()
  if (wallet !== store.wallet) setStore({ wallet, profile: null })
}

export function getAccount(): string | null {
  return hostWallet()
}

// Can a publish be signed as the account: by the hosting page, when it has a wallet.
export function canSign(): boolean {
  return hostWallet() !== null
}

// a module singleton, so the top-right avatar and the Account section read one source of truth
interface AuthStore {
  wallet: string | null
  profile: DclProfile | null
}
let store: AuthStore = { wallet: null, profile: null }
const listeners = new Set<() => void>()
function setStore(patch: Partial<AuthStore>): void {
  store = { ...store, ...patch }
  for (const l of listeners) l()
}

async function loadProfile(address: string): Promise<void> {
  const p = await fetchProfile(address)
  if (store.wallet === address) setStore({ profile: p })
}

// ---- profile (avatar) ----
export interface DclProfile {
  name: string
  hasClaimedName: boolean
  face256: string | null
}

const PEER_URL = 'https://peer.decentraland.org'

export async function fetchProfile(address: string): Promise<DclProfile | null> {
  try {
    const res = await fetch(`${PEER_URL}/lambdas/profiles/${address}`)
    if (!res.ok) return null
    const profile = (await res.json()) as {
      avatars?: Array<{ name?: string; hasClaimedName?: boolean; avatar?: { snapshots?: { face256?: string } } }>
    }
    const a = profile.avatars?.[0]
    if (a === undefined) return null
    return {
      name: a.name ?? '',
      hasClaimedName: a.hasClaimedName === true,
      face256: a.avatar?.snapshots?.face256 ?? null
    }
  } catch {
    return null
  }
}

// ---- React binding (all mounts share the module store above) ----
export interface AuthState {
  wallet: string | null
  profile: DclProfile | null
}

export function useAuth(): AuthState {
  const snap = useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => store
  )
  // restore-session profile: fetch once if we have a wallet but no profile yet
  useEffect(() => {
    if (snap.wallet !== null && snap.profile === null) void loadProfile(snap.wallet)
  }, [snap.wallet, snap.profile])
  // the host can sign in or out while the editor is open
  useEffect(() => {
    const poll = setInterval(syncHostIdentity, 3000)
    return () => clearInterval(poll)
  }, [])

  return { wallet: snap.wallet, profile: snap.profile }
}
