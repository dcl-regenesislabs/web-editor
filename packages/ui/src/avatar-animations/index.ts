import creatorHub from './catalog.json'
import editorClips from './library.json'
import builtins from './builtin.json'
import { readCapped } from '../read-capped'
import { inspectModel } from '../model-info'
import { animationLibraryBytes } from '../ai/library-bytes'

interface Described { ref: string; name: string; category: string; description: string; tags: string[] }

// A clip whose _emote.glb is imported into the project: Creator Hub's pack from builder-items by content hash, or
// one the editor ships beside its bundle (packages/kit/animations/). Both are held to sha256.
export type AnimationClip = Described & { seconds: number; loop?: boolean; filename: string; sha256: string } &
  ({ source: 'creator-hub'; hash: string } | { source: 'editor' })
// An emote the explorer resolves by id (the base-emotes and base-scene-emotes collections): nothing to import.
export type BuiltinEmote = Described & { source: 'built-in'; id: string; loop: boolean }
export type AvatarAnimation = AnimationClip | BuiltinEmote

export const PLAY_EMOTE_PERMISSION = 'ALLOW_TO_TRIGGER_AVATAR_EMOTE'

export const avatarAnimations: readonly AvatarAnimation[] = [
  ...builtins.map((emote): BuiltinEmote => ({ ...emote, source: 'built-in', ref: `builtin:${emote.id}` })),
  ...editorClips.map((clip): AnimationClip => ({ ...clip, source: 'editor' })),
  ...creatorHub.map((clip): AnimationClip => ({ ...clip, source: 'creator-hub' }))
]

export const animationPath = (entry: AnimationClip): string => `animations/${entry.filename}`
export const builtinPlayCall = (entry: BuiltinEmote): string => `triggerEmote({ predefinedEmote: '${entry.id}' })`

export async function matchesAnimation(bytes: Uint8Array, entry: AnimationClip): Promise<boolean> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('') === entry.sha256
}

async function fetchClip(entry: AnimationClip, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  if (entry.source === 'editor') return animationLibraryBytes(entry.filename)
  const response = await fetch(`https://builder-items.decentraland.org/contents/${entry.hash}`, { signal, credentials: 'omit', redirect: 'error' })
  if (!response.ok) throw new Error(`Animation download failed: HTTP ${response.status}.`)
  return readCapped(response, 5 * 1024 * 1024)
}

export async function downloadAnimation(entry: AnimationClip, signal: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = await fetchClip(entry, signal)
  signal.throwIfAborted()
  if (!(await matchesAnimation(bytes, entry))) throw new Error('The animation content hash does not match the catalog.')
  const model = inspectModel(bytes)
  if (model.animations.length === 0 || model.externalResources.length > 0) throw new Error('The animation must contain clips and no external dependencies.')
  return bytes
}
