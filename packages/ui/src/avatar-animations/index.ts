import catalog from './catalog.json'
import { readCapped } from '../read-capped'
import { inspectModel } from '../model-info'

export const avatarAnimations = catalog
export type AvatarAnimation = typeof catalog[number]
export const animationPath = (entry: AvatarAnimation): string => `animations/${entry.filename}`

export async function matchesAnimation(bytes: Uint8Array, entry: AvatarAnimation): Promise<boolean> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') === entry.sha256
}

export async function downloadAnimation(entry: AvatarAnimation, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(`https://builder-items.decentraland.org/contents/${entry.hash}`, { signal, credentials: 'omit', redirect: 'error' })
  if (!response.ok) throw new Error(`Animation download failed: HTTP ${response.status}.`)
  const bytes = await readCapped(response, 5 * 1024 * 1024)
  signal.throwIfAborted()
  if (!(await matchesAnimation(bytes, entry))) throw new Error('The animation content hash does not match the catalog.')
  const model = inspectModel(bytes)
  if (model.animations.length === 0 || model.externalResources.length > 0) throw new Error('The animation must contain clips and no external dependencies.')
  return bytes
}
