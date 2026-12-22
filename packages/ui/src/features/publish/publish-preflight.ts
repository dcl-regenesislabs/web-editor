// The questions asked BEFORE publishing: where does this scene sit, and may
// this wallet write there. Every one of them fails open — a check that blocks
// on its own failure would be a worse bug than the one it guards.
import type { EditorShell } from '@dcl-editor/contract'
import { worldsServer } from '../worlds/endpoints'
import { fetchWorldPermissions } from '../worlds/inventory'
import { titleUnset } from '../editor/scene-check-title'
import { footprintOf, type Footprint } from './publish-conflict'
import { listingGap, parcelPermissionMessage, worldPermissionMessage, type ListingGap } from './publish-copy'

// A shell that cannot publish gets no Publish entry point.
export function canPublish(shell: EditorShell | undefined): boolean {
  return shell?.publishScene !== undefined
}

// The scene's own parcels, as scene.json holds them. Null when we can't read
// them: the collision question then can't be asked at all, and the pick-time
// line drops the sentence that would have named a destination.
export async function readLocalFootprint(dir: string): Promise<Footprint | null> {
  const read = window.editorShell?.sceneSettings
  if (read === undefined) return null
  try {
    const s = await read(dir)
    const parcels = footprintOf(s.parcels)
    if (parcels.length === 0) return null
    return { base: footprintOf([s.base])[0] ?? parcels[0], parcels }
  } catch {
    return null
  }
}

// What the scene's listing still lacks, or null when nothing is missing or it
// can't be read. Advice: it never holds the publish.
export async function readListingGap(dir: string): Promise<ListingGap | null> {
  const read = window.editorShell?.sceneSettings
  if (read === undefined) return null
  try {
    const { title, thumbnailPath } = await read(dir)
    return listingGap(titleUnset(title) ? title : null, thumbnailPath !== null)
  } catch {
    return null
  }
}

// Advisory (the server re-checks authoritatively at upload). Passing
// --multi-scene is exactly what moves the server's gate from "may this wallet
// touch the world" to "may it touch THESE parcels", and a collaborator never
// sees the linker dapp's own check — so this is the only warning they get.
export async function deployDenial(world: string, wallet: string, parcels: string[]): Promise<string | null> {
  const p = await fetchWorldPermissions(world).catch(() => null)
  if (p === null) return null // can't tell — let the server decide
  if (p.owner === wallet || p.deployment.type === 'unrestricted') return null
  if (!p.deployment.wallets.includes(wallet)) return worldPermissionMessage(world)
  return await parcelDenial(world, wallet, parcels)
}

// The per-parcel list the linker dapp reads. Deliberately fail-open on every
// ambiguity — an unreachable endpoint, a shape we don't recognise, or an empty
// list is not proof of a denial, and refusing to publish on a guess is worse
// than letting the server answer.
async function parcelDenial(world: string, wallet: string, parcels: string[]): Promise<string | null> {
  if (parcels.length === 0) return null
  try {
    const url = `${worldsServer()}/world/${encodeURIComponent(world)}/permissions/deployment/address/${encodeURIComponent(wallet)}/parcels`
    const res = await fetch(url)
    if (!res.ok) return null
    const allowed = coordList(await res.json())
    if (allowed === null || allowed.length === 0) return null
    const free = new Set(allowed)
    const denied = footprintOf(parcels).find((c) => !free.has(c))
    return denied === undefined ? null : parcelPermissionMessage(world, denied)
  } catch {
    return null
  }
}

// Accepts the shapes such a list is served in — a bare array, `{parcels}` or
// `{allowed}`, of "x,y" strings or {x,y} pairs — and null for anything else.
function coordList(body: unknown): string[] | null {
  const wrapper = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : null
  const raw = Array.isArray(body) ? body : (wrapper?.parcels ?? wrapper?.allowed)
  if (!Array.isArray(raw)) return null
  const out: string[] = []
  for (const c of raw) {
    if (typeof c === 'string') out.push(c)
    else if (typeof c === 'object' && c !== null) {
      const p = c as { x?: unknown; y?: unknown }
      if (typeof p.x === 'number' && typeof p.y === 'number') out.push(`${p.x},${p.y}`)
    }
  }
  return footprintOf(out)
}
