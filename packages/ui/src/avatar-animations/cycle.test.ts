import { readFileSync } from 'node:fs'
import { AnimationMixer, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { expect, it } from 'vitest'
import { sampleAvatar } from '../three/avatar-motion'
import { avatarTemplate } from './bake'
import { createCycle } from '../../../kit/runtime-modules/pure/cycle'

const template = readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url))

it('keeps opposing contacts on the exported feet through rate changes, coasting and reversal', async () => {
  const rig = avatarTemplate(template)
  const code = `
    for (let i = 0; i <= 30; i++) {
      const a = 2*Math.PI*i/30
      const foot = s => ({at:[s*.15, .36+s*.14*Math.sin(a), .1+s*.14*Math.cos(a)]})
      pose(i/30, {offset:[0,-.12,0], LeftFootReach:foot(1), RightFootReach:foot(-1)})
    }`
  const feet = ['LeftFoot', 'RightFoot']
  const clip = rig.exportClip('turn', sampleAvatar(code, rig.nodes, true).samples, true, feet)
  const cycle = createCycle({ seconds: clip.seconds, paths: clip.traces! })
  const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
  const mixer = new AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  const check = (dt: number, rate: number, phase: number) => {
    const f = cycle.advance(dt, rate)
    expect(f.phase).toBeCloseTo(phase)
    mixer.setTime(f.playbackTime)
    for (const foot of feet) {
      const p = f.point(foot)
      const ankle = scene.getObjectByName('Avatar_' + foot)!.getWorldPosition(new Vector3())
      expect(ankle.distanceTo(new Vector3(-p.x, p.y, p.z))).toBeLessThan(.002)
    }
    expect(f.point('LeftFoot').y + f.point('RightFoot').y).toBeCloseTo(.72)
  }
  check(.25, 1, .25)
  check(.25, 0, .25)
  check(.4, 2, .05)
  check(.1, -1, .95)
  cycle.reset()
  check(0, 1, 0)
})
