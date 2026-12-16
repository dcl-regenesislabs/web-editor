// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import * as T from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { craft, prepareCraft } from './craft'
import { toSceneAxes } from './build-passes'
import { geometryAudit, varies } from './geometry-audit'
import { completeRestPoses } from './craft-motion'

function figure(shaped: boolean) {
  const root = new T.Group()
  const clips: T.AnimationClip[] = []
  const { limb, segment, rod, hand, loop } = craft(root, clips)
  const draw = shaped ? segment : rod
  const arms = [-1, 1].map(side => {
    const x = side * 0.25
    const arm = limb(root, [x, 1.45, 0], [x, 1.15, 0], [x, 0.88, 0])
    draw(arm.upper, 0x447799, [0, 0, 0], [0, -0.3, 0], 0.06, 0.05)
    draw(arm.lower, 0x443322, [0, 0, 0], [0, -0.27, 0], 0.045, 0.035)
    if (shaped) hand(arm.foot, 0x443322, [0, 0, 0], side)
    return arm
  })
  loop('Reach', 1, t => {
    for (const arm of arms) {
      arm.upper.rotation.x = 0.3 * Math.sin(t)
      arm.lower.rotation.x = 0.4 + 0.35 * Math.sin(t)
    }
  })
  toSceneAxes(root, clips)
  return { root, clips }
}

it('alerts the reviewer to plain cylinders across moving joints, ignoring static pipes', () => {
  const { root, clips } = figure(false)
  expect(geometryAudit(root, [])).toEqual([])
  expect(geometryAudit(root, clips)).toEqual([expect.stringContaining('segment')])
})

it('keeps the hand attached to the forearm through export and playback', async () => {
  const { root, clips } = figure(true)
  expect(geometryAudit(root, clips)).toEqual([])
  const output = prepareCraft(root, clips)
  const glb = await new GLTFExporter().parseAsync(output, { binary: true, animations: clips })
  if (!(glb instanceof ArrayBuffer)) throw Error('Expected binary GLB')
  const { scene, animations } = await new GLTFLoader().parseAsync(glb, '')
  const mixer = new T.AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  const pose = (time: number) => {
    mixer.setTime(time)
    return new T.Box3().setFromObject(scene, true)
  }
  const start = pose(0)
  const wristY = 1.15 - 0.27 * Math.cos(0.4)
  expect(wristY - start.min.y).toBeGreaterThan(0.13)
  expect(pose(0.25).min.z).toBeLessThan(start.min.z - 0.15)
  expect(pose(1).min.distanceTo(start.min)).toBeLessThan(0.001)
})

it('rounds both joints, gives the muscle a belly and varies the hand pose without scaling the rig', () => {
  const root = new T.Group()
  const { segment, hand } = craft(root, [])
  const muscle = segment(root, 0xffffff, [0, 0, 0], [0.4, 0, 0], 0.08, 0.04)
  const box = new T.Box3().setFromObject(muscle, true)
  expect(box.min.x).toBeLessThan(0)
  expect(box.max.x).toBeGreaterThan(0.4)
  expect(box.max.z).toBeGreaterThan(0.08)
  const pose = (side: number, curl: number) => new T.Box3().setFromObject(hand(root, 0xffffff, [0, 0, 0], side, 0.2, curl), true)
  expect(pose(-1, 0).min.x).toBeCloseTo(-pose(1, 0).max.x)
  expect(pose(1, 1).min.y).toBeGreaterThan(pose(1, 0).min.y + 0.04)
  expect(() => pose(1, NaN)).toThrow(/curl/)
  expect(root.scale.toArray()).toEqual([1, 1, 1])
})

it('exports both the rest pose and a moving part with its fixed parent pose', async () => {
  const root = new T.Group()
  const clips: T.AnimationClip[] = []
  const { group, rod, loop } = craft(root, clips)
  const pivot = group(root)
  const wheel = group(pivot)
  rod(wheel, 0x447799, [0, 0, 0], [0, 0.5, 0], 0.1)
  pivot.scale.setScalar(0.001)
  loop('Closed', 1, 'rest')
  loop('Spin', 1, t => {
    pivot.scale.setScalar(1)
    wheel.rotation.z = t
  })
  completeRestPoses(root, clips)
  toSceneAxes(root, clips)
  const output = prepareCraft(root, clips)
  const glb = await new GLTFExporter().parseAsync(output, { binary: true, animations: clips })
  if (!(glb instanceof ArrayBuffer)) throw Error('Expected binary GLB')
  const { scene, animations } = await new GLTFLoader().parseAsync(glb, '')
  expect(animations.map(clip => [clip.name, clip.tracks.some(varies)])).toEqual([['Closed', false], ['Spin', true]])
  const mixer = new T.AnimationMixer(scene)
  const groupNode = scene.getObjectByName(pivot.name)
  for (const i of [1, 0]) {
    mixer.stopAllAction()
    mixer.clipAction(animations[i]).play()
    mixer.update(0.25)
    expect(groupNode?.scale.x).toBeCloseTo(i ? 1 : 0.001, 5)
  }
})
