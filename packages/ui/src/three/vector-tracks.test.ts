import { expect, it } from 'vitest'
import * as T from 'three'
import { expandVectorTracks } from './vector-tracks'
import { toSceneAxes } from './build-passes'

function fixture() {
  const root = new T.Group()
  const part = new T.Group()
  part.name = 'Surface'
  part.position.set(3, 0.66, 8)
  part.scale.set(2, 1, 3)
  root.add(part)
  return { root, part }
}
it('expands a single axis without resetting the stationary coordinates or reversing height', () => {
  const { root } = fixture()
  const clip = new T.AnimationClip('Idle', 6, [
    new T.NumberKeyframeTrack('Surface.position[y]', [0, 3, 6], [0.66, 0.672, 0.66])
  ])
  expandVectorTracks(root, [clip])
  toSceneAxes(root, [clip])
  const [track] = clip.tracks
  expect(track.name).toBe('Surface.position')
  expect(track.getValueSize()).toBe(3)
  expect(track.values).toEqual(new Float32Array([-3, 0.66, 8, -3, 0.672, 8, -3, 0.66, 8]))
})
it('combines axes with different sample times, keeps step interpolation and restores the original pose', () => {
  const { root, part } = fixture()
  const clip = new T.AnimationClip('Loop', 2, [
    new T.NumberKeyframeTrack('Surface.position[x]', [0, 2], [0, 2]),
    new T.NumberKeyframeTrack('Surface.position[z]', [0, 1, 2], [8, 5, 8]),
    new T.NumberKeyframeTrack('Surface.scale[1]', [0, 1, 2], [1, 3, 1], T.InterpolateDiscrete)
  ])
  expandVectorTracks(root, [clip])
  expect(clip.tracks).toHaveLength(2)
  const mixer = new T.AnimationMixer(root)
  const action = mixer.clipAction(clip).play()
  mixer.setTime(0.5)
  expect(part.scale.toArray()).toEqual([2, 1, 3])
  mixer.setTime(1)
  expect(part.position.toArray()).toEqual([1, expect.closeTo(0.66), 5])
  expect(part.scale.toArray()).toEqual([2, 3, 3])
  action.stop()
  expect(part.position.toArray()).toEqual([3, 0.66, 8])
})
it('rejects ambiguous vector bindings before writing a GLB', () => {
  const { root } = fixture()
  const clip = new T.AnimationClip('Conflict', 1, [
    new T.NumberKeyframeTrack('Surface.scale[y]', [0], [1]),
    new T.VectorKeyframeTrack('Surface.scale', [0], [1, 2, 3])
  ])
  expect(() => expandVectorTracks(root, [clip])).toThrow('Combine')
})
