import { Type, type Static } from 'typebox'
import { modelSlug, object } from '../../../contract/src/assistant.ts'
import type { BrowserCall } from './types.ts'

export const avatarMotions = Type.Optional(Type.Array(Type.Object({
  action: Type.String({ minLength: 1, description: 'Action ID from bindings.actions.' }),
  name: Type.String({ minLength: 1, maxLength: 44 }),
  playback: Type.Union([Type.Literal('movement'), Type.Literal('emote')]),
  loop: Type.Boolean(),
  code: Type.String({ minLength: 1, maxLength: 60_000, description: 'Pose script from game-feel/avatar-motion.md.' })
}, { additionalProperties: false }), {
  minItems: 1,
  description: 'Build these custom player poses before dispatching writers. Use movement for a riding stance or custom locomotion, emote for stationary work or an upper-body gesture over normal walking. Writers receive actual paths. Omit for planning only.'
}))

type Motion = Static<typeof avatarMotions>[number]

export function checkMotions(plan: Record<string, unknown>) {
  if (!Array.isArray(plan.avatarMotions)) return
  if (plan.revise || (!plan.models && !plan.modules)) throw Error('Include avatarMotions only with new game build jobs.')
  const actions = object(plan.bindings) && Array.isArray(plan.bindings.actions) ? plan.bindings.actions.filter(object) : []
  const names = new Set<string>()
  for (const motion of plan.avatarMotions as Motion[]) {
    const slug = modelSlug(motion.name)
    if (!slug || names.has(slug)) throw Error('Give each avatar motion a distinct name with letters or numbers.')
    names.add(slug)
    if (!actions.some(action => action.id === motion.action)) throw Error('Unknown avatar motion action ID ' + motion.action)
  }
}

export async function bakeMotions(plan: Record<string, unknown>, call: BrowserCall, signal?: AbortSignal) {
  if (!Array.isArray(plan.avatarMotions)) return plan
  const avatarClips = []
  for (const { action, playback, name, loop, code } of plan.avatarMotions as Motion[]) {
    signal?.throwIfAborted()
    const result: unknown = JSON.parse(await call('scene_request', {
      request: { type: 'buildModel', avatar: true, name, loop, code }, label: 'Animating ' + name
    }, signal))
    if (!object(result) || typeof result.seconds !== 'number' || typeof result.path !== 'string' || !/^animations\/[a-z0-9-]+_emote\.glb$/.test(result.path)) {
      throw Error('Missing avatar clip for ' + name)
    }
    avatarClips.push({ action, playback, name, loop, path: result.path, seconds: result.seconds })
  }
  const { avatarMotions: _jobs, ...rest } = plan
  return { ...rest, avatarClips }
}
