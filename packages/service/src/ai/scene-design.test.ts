import { expect, it, vi } from 'vitest'
import { encodeSceneDesign, readSceneDesign, SCENE_DESIGN_PATH } from '../../../contract/src/scene-design.ts'
import { designBrief, prepareSceneDesign } from './scene-design.ts'

const original = {
  settings: { gateRadius: 1.6, goal: 5, start: [1, 2, 3], tint: 'ink', timed: false, gates: [{ name: 'Arch', at: [8, 1, 3] }] },
  course: { width: 5, points: [[5, 5, 5], [12, 2, 18]], widths: [[2, 4]], gaps: [[7, 8]] }
}

it('round-trips only gameplay data from the script without executing project code', () => {
  const content = encodeSceneDesign({ ...original, game: 'private', modules: { contract: 'task' } })
  expect(readSceneDesign(content)).toEqual(original)
  expect(() => readSceneDesign(content + 'throw 1')).toThrow()
  expect(() => readSceneDesign('export const sceneDesign = [3]')).toThrow()
})

it('locates the player start after a course lead-in, preserving the lane and excluding gaps', () => {
  const world = { spawn: [39.35, 14] }
  const course = { width: 8, points: [[40, 0, 6], [40, 0, 36]] }
  const start = '{"distance":8,"right":-0.65}'
  expect(designBrief({ world, course })).toContain(start)
  expect(designBrief({ world, course: { ...course, gaps: [[7, 9]] } })).not.toContain(start)
  expect(designBrief({ world: { spawn: [40, 2] }, course })).not.toContain('"distance":0')
})

it('keeps airborne results moving even without a knockout and leaves ejection to the rider', () => {
  const plan = {
    playthrough: { defeat: { action: 'fall', respawn: 'retry' } },
    avatarClips: [{ action: 'fall', playback: 'movement' }]
  }
  const fixed = designBrief(plan)
  expect(fixed).toContain('coast:')
  expect(fixed).toContain('pilot.update(dt,{})')
  expect(fixed).not.toContain('sceneDesign')
  const timed = { avatarClips: [{ action: 'glide', playback: 'movement' }], playthrough: { defeat: false } }
  expect(designBrief(timed)).toContain('coast:')
  expect(designBrief(timed, true)).toBe('')
  expect(designBrief({ ...timed, avatarClips: [] })).toBe('')
  const exposed = { ...plan, settings: { ejectSpeed: 4 } }
  expect(designBrief(exposed)).toContain('pilot.crashed')
  expect(designBrief(exposed)).not.toContain('coast:')
  expect(designBrief(exposed, true)).not.toContain('pilot.crashed')
  const shared = designBrief({ ...exposed, bindings: { owner: 'server' }, playthrough: { defeat: { respawn: 'checkpoint' } } })
  expect(shared).toContain('respawnPlayer')
  expect(shared).not.toContain('LocalLife')
  expect(designBrief({ ...exposed, bindings: { owner: 'local' } })).toContain('LocalLife')
})

it('writes once, protects hand edits and refuses to acknowledge a lost write', async () => {
  const call = vi.fn().mockResolvedValueOnce(JSON.stringify({ content: null, revision: null }))
    .mockResolvedValueOnce(JSON.stringify({ revision: 'created' }))
  const path = SCENE_DESIGN_PATH
  const content = encodeSceneDesign(original)
  const create = await prepareSceneDesign(original, undefined, call)
  expect(call).toHaveBeenCalledTimes(1)
  await create?.()
  expect(call).toHaveBeenLastCalledWith('write_file', { path, revision: null, content }, undefined)
  call.mockResolvedValueOnce(JSON.stringify({ revision: 'created', content }))
  expect(await prepareSceneDesign(original, original, call)).toBeUndefined()
  expect(call).toHaveBeenCalledTimes(3)
  const edit = { ...original, revise: 'base', settings: { goal: 7 } }
  call.mockResolvedValueOnce(JSON.stringify({ content: content + '// hand edits', revision: 'mine' }))
  await expect(prepareSceneDesign(edit, original, call)).rejects.toThrow(/separate edits/)
  expect(call).toHaveBeenCalledTimes(4)
  call.mockResolvedValueOnce(JSON.stringify({ content, revision: 'created' })).mockResolvedValueOnce('{}')
  const save = await prepareSceneDesign(edit, original, call)
  await expect(save?.()).rejects.toThrow(/Unconfirmed/)
  expect(call).toHaveBeenLastCalledWith('write_file', { path, revision: 'created', content: encodeSceneDesign(edit) }, undefined)
})
