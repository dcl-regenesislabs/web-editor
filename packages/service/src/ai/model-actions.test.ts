import { expect, it } from 'vitest'
import { bindActionClips } from './model-actions.ts'
import { missingRequiredClips } from './model-delivery.ts'

const task = { name: 'Route', slug: 'builtin:task-point', params: { successClip: 'Open', readyClip: 'Flutter' } }

it('keeps an optional static pose while checking both task animations for movement', () => {
  const model = bindActionClips({ into: 'Door', brief: 'Copper door', requiredClips: ['Idle', 'Flutter'] }, task)
  const clips = ['Idle', 'Flutter', 'Open']
  expect(model.requiredClips).toEqual(clips)
  expect(model.autoplay).toBe(false)
  for (const active of ['Flutter', 'Open']) {
    const clipDetails = clips.map(name => ({ name, changing: name === active }))
    expect(missingRequiredClips({ clips, clipDetails }, clips, model.actionClips)).toEqual([active === 'Flutter' ? 'Open' : 'Flutter'])
  }
})

it('rejects identical names before asking for incompatible poses', () => {
  expect(() => bindActionClips({ into: 'Door', brief: 'Gate' }, {
    ...task, params: { successClip: 'Open', readyClip: ' Open ' }
  })).toThrow(/distinct names/)
})
