import { readFileSync } from 'node:fs'
import { AnimationMixer, LoopOnce, Quaternion, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { inspectModel } from '../model-info'
import { sampleAvatar } from '../three/avatar-motion'
import { avatarTemplate } from './bake'

const template = readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url))

function bake(code: string, loop = false) {
  const rig = avatarTemplate(template)
  return rig.exportClip('low-reach', sampleAvatar(code, rig.nodes), loop)
}

describe('avatar motion', () => {
  it('reports all unreachable wrist keys in their own coordinate frames with usable corrections', () => {
    const program = (a: string, b: string) =>
      `pose(0,{});pose(.8,{RightReach:{at:${a}}});pose(.97,{Head:[0,30,0],LeftReach:{from:"Head",at:${b}}});pose(1.3,{})`
    let message = ''
    try { bake(program('[1,2,2]', '[0,1,1]')) } catch (error) { message = String(error) }
    expect(message).toContain('Right wrist out of reach at 0.80')
    expect(message).toContain('Left wrist out of reach at 0.97')
    const suggestions = [...message.matchAll(/at:(\[[^\]]+\])/g)]
    expect(suggestions).toHaveLength(2)
    expect(() => bake(program(suggestions[0][1], suggestions[1][1]))).not.toThrow()
  })

  it.each([
    { stance: 'plant([.01,.27,68],[-.01,-.27,101])', left: [-.01,-.27], right: [.01,.27], yaw: 84 },
    { stance: 'plant()', left: [.089, 0], right: [-.089, 0], yaw: 0 },
    { stance: 'plant([.039,.277,-73],[.039,-.277,-107])', left: [.039,.277], right: [.039,-.277], yaw: -80 }
  ])('keeps both feet planted through a full crouch with $stance', async ({ stance, left, right, yaw }) => {
    const clip = bake(`
      ${stance}
      const bend = (t, y, angle) => pose(t, {offset:[.04,y,.02], Hips:[0,${yaw},0], Spine:[angle,0,0]})
      bend(0,-.14,0)
      bend(.6,-.32,25)
      bend(1.2,-.14,0)
    `, true)
    expect(clip).toMatchObject({ clip: 'low_reach_Avatar', frames: 37, seconds: 1.2 })
    expect(inspectModel(clip.bytes)).toMatchObject({ animations: [clip.clip], externalResources: [] })
    const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
    expect(animations[0].tracks).toHaveLength(63)
    const mixer = new AnimationMixer(scene)
    const action = mixer.clipAction(animations[0]).setLoop(LoopOnce, 1)
    action.clampWhenFinished = true
    action.play()
    const at = (name: string) => scene.getObjectByName('Avatar_' + name)!.getWorldPosition(new Vector3())
    mixer.setTime(0)
    const start = at('Head')
    const height = at('LeftFoot').y
    for (let frame = 0; frame <= 36; frame++) {
      mixer.setTime(frame / 30)
      for (const [name, [x,z]] of [['LeftFoot', left], ['RightFoot', right]] as const) {
        expect(at(name).distanceTo(new Vector3(x, height, z))).toBeLessThan(.0001)
      }
      if (frame === 18) expect(at('Head').y).toBeLessThan(start.y - .17)
    }
    expect(at('Head').distanceTo(start)).toBeLessThan(.0001)
  })

  it('keeps the riding tuck compact above planted feet during a deep forward bend', async () => {
    const clip = bake(`
      plant([.03,-.34,73],[-.03,.34,38])
      for (const t of [0,.4,.8]) {
        pose(t, {
          offset:[0,t===.4?-.41:-.39,-.08], Hips:[0,45,0],
          Spine:[32,-33,0], Spine1:[27,0,0], Head:[-48,-12,0],
          LeftReach:{from:"Hips",at:[.14,.16,-.07]},
          RightReach:{from:"Hips",at:[-.14,.16,-.07]}
        })
      }
    `, true)
    const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
    const mixer = new AnimationMixer(scene)
    mixer.clipAction(animations[0]).play()
    const at = (name: string) => scene.getObjectByName('Avatar_' + name)!.getWorldPosition(new Vector3())
    for (let frame = 0; frame < clip.frames; frame++) {
      mixer.setTime(frame / 30)
      for (const side of ['Left', 'Right']) {
        expect(at(side + 'Hand').y).toBeLessThan(at('Head').y - .2)
        expect(at(side + 'Hand').distanceTo(at('Hips'))).toBeLessThan(.25)
        expect(at(side + 'Foot').y).toBeCloseTo(.082, 2)
      }
    }
  })

  it('keeps one wrist relative to the turning head and the other on a fixed target', async () => {
    const clip = bake(`
      plant()
      const hold = (t, yaw) => pose(t, {
        offset:[0,-.12,0], Head:[0,yaw,0],
        RightReach:{from:"Head",at:[-.12,0,.15],turn:[0,180,0]},
        LeftReach:{at:[.26,1.1,.32]}
      })
      pose(0,{})
      hold(.4,-30)
      hold(1.4,30)
      pose(1.8,{})
    `, true)
    const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
    const head = scene.getObjectByName('Avatar_Head')!
    const neutral = head.getWorldQuaternion(new Quaternion()).invert()
    const mixer = new AnimationMixer(scene)
    mixer.clipAction(animations[0]).play()
    for (let frame = 12; frame <= 42; frame++) {
      mixer.setTime(frame / 30)
      const facing = head.getWorldQuaternion(new Quaternion()).multiply(neutral)
      const target = new Vector3(-.12,0,.15).applyQuaternion(facing).add(head.getWorldPosition(new Vector3()))
      const right = scene.getObjectByName('Avatar_RightHand')!.getWorldPosition(new Vector3())
      const left = scene.getObjectByName('Avatar_LeftHand')!.getWorldPosition(new Vector3())
      expect(right.distanceTo(target)).toBeLessThan(.0001)
      expect(left.distanceTo(new Vector3(.26,1.1,.32))).toBeLessThan(.0001)
    }
  })

  it.each([
    ['pose(0,{})', /two timed/],
    ['pose(0,{});pose(0,{})', /increase/],
    ['pose(0,{});pose(10,{})', /300 keys/],
    ['pose(0,{});pose(1,{RightReach:{at:[2,2,2]}})', /wrist out of reach/],
    ['pose(0,{});pose(.4,{RightReach:{at:[2,2,2]}});pose(1,{})', /wrist out of reach at 0.40/],
    ['pose(0,{});pose(.41,{RightReach:{at:[2,2,2]}});pose(1,{})', /wrist out of reach at 0.41/],
    ['pose(0,{LeftReach:{at:[0,0,0]},LeftArm:[0,0,0]})', /controls the arm/],
    ['pose(0,{Elbow:[1,2,3]})', /Unknown avatar bone/],
    ['pose(0,{Head:[1,2,NaN]})', /finite/],
    ['plant();pose(0,{});pose(1,{Hips:[0,165,0],offset:[0,-.2,0]})', /turn across planted legs/],
    ['plant();pose(0,{LeftLeg:[0,0,0]})', /plant controls/],
    ['plant();pose(0,{RightToeBase:[0,0,0]})', /plant controls/],
    ['plant();pose(0,{});pose(1,{offset:[0,2,0]})', /out of reach/],
    ['pose(0,{});pose(1,{RightArm:[30,0,0]})', /End a loop/]
  ])('rejects invalid choreography %s', (code, error) => {
    expect(() => bake(code, true)).toThrow(error)
  })

  it('checks untrusted samples before writing any GLB', () => {
    const rig = avatarTemplate(template)
    const samples = sampleAvatar('pose(0,{});pose(.1,{})', rig.nodes)
    const exportSamples = (values: Float32Array) => rig.exportClip('pose', values, false)
    expect(() => exportSamples(samples.slice(1))).toThrow(/count/)
    expect(() => exportSamples(samples.slice().fill(0))).toThrow(/rotation/)
    expect(() => exportSamples(samples.slice().fill(NaN))).toThrow(/finite/)
    expect(() => exportSamples(samples.slice().fill(1e9, -1))).toThrow(/hips/)
  })
})
