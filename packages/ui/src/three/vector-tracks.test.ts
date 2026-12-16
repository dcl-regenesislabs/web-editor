// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import * as T from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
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
it('exports complete rotations through GLB even if the start and end face the same way', async () => {
  const { root, part } = fixture()
  part.add(new T.Mesh(new T.BoxGeometry()))
  const clip = new T.AnimationClip('Turn', 4, [
    new T.NumberKeyframeTrack(part.uuid + '.rotation[y]', [0, 4], [0, 4 * Math.PI])
  ])
  expandVectorTracks(root, [clip])
  toSceneAxes(root, [clip])
  const glb = await new GLTFExporter().parseAsync(root, { binary: true, animations: [clip] })
  const scene = await new GLTFLoader().parseAsync(glb as ArrayBuffer, '')
  const mixer = new T.AnimationMixer(scene.scene)
  mixer.clipAction(scene.animations[0]).play()
  for (const time of [0.5, 1, 1.5, 2.5, 3.5]) {
    mixer.setTime(time)
    const expected = new T.Quaternion().setFromEuler(new T.Euler(0, -time * Math.PI, 0))
    expect(scene.scene.getObjectByName('Surface')!.quaternion.angleTo(expected)).toBeLessThan(0.001)
  }
})

it('combines Euler axes without losing the bind pose, rotation order or step interpolation', () => {
  const { root, part } = fixture()
  part.rotation.set(0.2, 0.3, 0.4, 'ZYX')
  const clip = new T.AnimationClip('Tip', 2, [
    new T.NumberKeyframeTrack('Surface.rotation[x]', [0, 2], [0, 1], T.InterpolateDiscrete),
    new T.NumberKeyframeTrack('Surface.rotation[z]', [0, 1, 2], [0.4, 0.7, 0.4], T.InterpolateDiscrete)
  ])
  expandVectorTracks(root, [clip])
  expect(clip.tracks).toHaveLength(1)
  expect(clip.tracks[0].getInterpolation()).toBe(T.InterpolateDiscrete)
  expect(part.rotation.x).toBe(0.2)
  const mixer = new T.AnimationMixer(root)
  mixer.clipAction(clip).play()
  mixer.setTime(1.5)
  expect(part.quaternion.angleTo(new T.Quaternion().setFromEuler(new T.Euler(0, 0.3, 0.7, 'ZYX')))).toBeLessThan(0.001)
})

it('rejects conflicting or unbounded rotation data before sampling', () => {
  const { root } = fixture()
  const axis = (value: number) => new T.NumberKeyframeTrack('Surface.rotation[z]', [0, 1], [0, value])
  const clip = new T.AnimationClip('Overlap', 1, [
    new T.QuaternionKeyframeTrack('Surface.quaternion', [0], [0, 0, 0, 1]), axis(1)
  ])
  expect(() => expandVectorTracks(root, [clip])).toThrow('Combine')
  for (const value of [Infinity, 1e25]) {
    expect(() => expandVectorTracks(root, [new T.AnimationClip('Invalid', 1, [axis(value)])])).toThrow('Euler')
  }
})

it('rejects ambiguous vector bindings before writing a GLB', () => {
  const { root } = fixture()
  const clip = new T.AnimationClip('Conflict', 1, [
    new T.NumberKeyframeTrack('Surface.scale[y]', [0], [1]),
    new T.VectorKeyframeTrack('Surface.scale', [0], [1, 2, 3])
  ])
  expect(() => expandVectorTracks(root, [clip])).toThrow('Combine')
})
