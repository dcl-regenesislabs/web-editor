import { Type, type Static } from 'typebox'
import { modelSlug, object } from '../../../contract/src/assistant.ts'
import type { Bindings } from './design-bindings.ts'
import type { BrowserCall } from './types.ts'

export const avatarMotions = Type.Optional(Type.Array(Type.Object({
  action: Type.String({ minLength: 1, description: 'Action ID from bindings.actions with avatar:clip.' }),
  name: Type.String({ minLength: 1, maxLength: 44 }),
  playback: Type.Union([Type.Literal('movement'), Type.Literal('emote')]),
  loop: Type.Boolean(),
  upperBody: Type.Optional(Type.Boolean({ description: 'Overlay an emote while walking.' })),
  ref: Type.Optional(Type.String({ pattern: '\\S', description: 'Exact importable search_animations ref when the pose fits. Omit code.' })),
  code: Type.Optional(Type.String({ pattern: '\\S', maxLength: 60_000, description: 'Otherwise write a pose script from game-feel/avatar-motion.md.' }))
}, { additionalProperties: false }), {
  minItems: 1,
  description: 'Resolve exact library matches or bake custom poses before dispatch. Use movement for locomotion and emote for actions. For planning only, omit jobs and leave new avatar choices unset.'
}))

type Motion = Static<typeof avatarMotions>[number]

export function checkMotions(plan: Record<string, unknown>, newGame = false, previous?: unknown): Record<string, unknown> {
  const jobs = plan.avatarMotions as Motion[] | undefined
  if (plan.revise && jobs) throw Error('Send design edits without avatar motion jobs.')
  const { actions, targets, locomotion } = plan.bindings as Bindings
  const building = !plan.revise && (newGame || plan.models || plan.modules || plan.defer || jobs)
  const retained = !newGame && Array.isArray(previous) ? previous.filter(c => object(c) &&
    actions.some(a => a.avatar === 'clip' && a.id === c.action) && !jobs?.some(job => job.action === c.action)) : []
  const names = new Set<string>()
  for (const motion of jobs ?? []) {
    const slug = modelSlug(motion.name)
    if (!slug || names.has(slug)) throw Error('Give each avatar motion a distinct name with letters or numbers.')
    names.add(slug)
    if (!actions.some(action => action.id === motion.action)) throw Error('Unknown avatar motion action ID ' + motion.action)
    if (!!motion.code === !!motion.ref) throw Error(motion.name + ' needs exactly one catalog ref or custom pose code.')
    if (motion.ref?.startsWith('builtin:')) throw Error('Choose an importable clip or write a pose. Built-in social emotes have no clip file.')
    if (motion.upperBody && motion.playback !== 'emote') throw Error('Only emotes support upperBody.')
  }
  if (newGame && !locomotion) throw Error('Set bindings.locomotion. For riding or custom travel supply {actions,gear?} with movement clips on the player. Use onFoot for ordinary travel or remote for remote devices.')
  if ((building || plan.revise) && typeof locomotion === 'object') {
    if (locomotion.gear && !targets.includes(locomotion.gear)) throw Error('Missing locomotion gear target ' + locomotion.gear)
    const available = [...(jobs ?? []), ...retained]
    for (const id of locomotion.actions) {
      const action = actions.find(a => a.id === id)
      const clips = available.filter(c => c.action === id)
      if (action?.avatar !== 'clip' || !clips.length || clips.some(c => c.playback !== 'movement'))
        throw Error(id + ' needs avatar:clip with avatarMotions playback:movement on the player. A model clip cannot pose the player.')
    }
  }
  const undecided = actions.find(a => !a.avatar)
  if (building && undecided) throw Error(undecided.id + ' needs an explicit avatar choice. Use native for ordinary travel, UI or automatic processes.')
  for (const a of actions) {
    const ordered = jobs?.some(m => m.action === a.id)
    if (a.avatar === 'clip' && !ordered && !retained.some(c => c.action === a.id)) {
      if (plan.revise) throw Error(a.id + ' has no recorded motion. Send a full plan with avatarMotions and omit revise.')
      throw Error(a.id + ' needs avatarMotions with an exact catalog ref or custom pose code.')
    }
    if (!building) continue
    if (a.avatar !== 'clip' && ordered) throw Error(a.id + ' has conflicting playback. Use avatar:clip for avatarMotions.')
    if (a.avatar === 'native') {
      if (a.tool || a.motion || a.contact) throw Error(a.id + ' describes physical work. Bind a matching prefab motion or avatar:clip.')
      continue
    }
    if (!a.motion || !a.contact || !a.feedback || !a.cancel)
      throw Error(a.id + ' needs motion, contact, feedback and cancel for the player action.')
    if (a.avatar === 'clip') continue
    const station = a.avatar !== 'mine'
    const via = station ? 'work-station' : 'resource-node'
    if (a.via !== via && a.via !== 'builtin:' + via) throw Error(a.id + ' needs ' + via + ' for ' + a.avatar + ' or avatar:clip for custom scripts.')
    if (actions.some(other => other.target === a.target && (other.via === via || other.via === 'builtin:' + via) && other.avatar !== 'native' && other.avatar !== a.avatar))
      throw Error(a.target + ' cannot play different built-in work motions. Use separate stations or a custom controller.')
  }
  if (!retained.length && plan.avatarClips === undefined) return plan
  const { avatarClips: _old, ...rest } = plan
  return retained.length ? { ...rest, avatarClips: retained } : rest
}

export async function bakeMotions(plan: Record<string, unknown>, call: BrowserCall, signal?: AbortSignal) {
  if (!Array.isArray(plan.avatarMotions)) return plan
  const avatarClips = Array.isArray(plan.avatarClips) ? [...plan.avatarClips] : []
  for (const { action, playback, name, loop, code, ref, upperBody } of plan.avatarMotions as Motion[]) {
    signal?.throwIfAborted()
    const result: unknown = JSON.parse(ref
      ? await call('asset_request', { action: 'import_animation', ref, label: 'Importing ' + name }, signal)
      : await call('scene_request', {
          request: { type: 'buildModel', avatar: true, name, loop, code }, label: 'Animating ' + name
        }, signal))
    if (!object(result) || typeof result.seconds !== 'number' || typeof result.path !== 'string' || !/^animations\/[\w-]+_emote\.glb$/i.test(result.path)) {
      throw Error('Missing avatar clip for ' + name)
    }
    avatarClips.push({ action, playback, name, loop, ...(upperBody ? { upperBody } : {}), path: result.path, seconds: result.seconds })
  }
  const { avatarMotions: _jobs, ...rest } = plan
  return { ...rest, avatarClips }
}

export function withWorkMotion<T extends { name?: unknown; slug?: unknown; params?: unknown }>(placement: T, bindings: unknown): T {
  if (placement.slug !== 'builtin:work-station' || !object(bindings) || !Array.isArray(bindings.actions)) return placement
  const match = bindings.actions.find(a => object(a) && a.target === placement.name && (a.avatar === 'chop' || a.avatar === 'stir'))
  if (!object(match)) return placement
  const params = object(placement.params) ? placement.params : {}
  return { ...placement, params: { mode: 'hold to work', workAnimation: match.avatar, ...(match.clip ? { workClip: match.clip } : {}), ...params } }
}
