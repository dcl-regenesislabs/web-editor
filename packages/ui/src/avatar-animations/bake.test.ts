import { readFileSync } from 'node:fs'
import { AnimationMixer, Line3, LoopOnce, Quaternion, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { inspectModel } from '../model-info'
import { sampleAvatar } from '../three/avatar-motion'
import { avatarTemplate } from './bake'
import { makeControl, makeStroke } from '../../../kit/runtime-modules/pure/stroke'

const template = readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url))

function bake(code: string, loop = false) {
  const rig = avatarTemplate(template)
  return rig.exportClip('low-reach', sampleAvatar(code, rig.nodes), loop)
}

describe('avatar motion', () => {
  it('keeps fingers on a sliding handle and a foot grounded through reversals', async () => {
    const def = { axis: [1, 0, 0], range: [-1.2, 1.2], travel: .85,
      grips: [{ at: [.22, 1.18, .42], axis: [0, 1, 0], back: [1, 0, 0], radius: .027 }] }
    const clip = bake('makeControl(' + JSON.stringify(def) + ').poses()')
    const control = makeControl(def)
    expect(clip.seconds).toBeCloseTo(control.seconds)
    const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
    const mixer = new AnimationMixer(scene)
    mixer.clipAction(animations[0]).setLoop(LoopOnce, 1).play()
    const joint = (name: string) => scene.getObjectByName('Avatar_' + name)!.getWorldPosition(new Vector3())
    const ground = joint('RightFoot').y
    let still = 0
    let prev: Vector3[] = []
    for (let i = 0; i < control.frames; i++) {
      const x = -1.2 + 2.4 * i / control.frames
      const f = control.at(x)
      mixer.setTime(f.playbackTime)
      const fingers = joint('RightHandMiddle2')
      expect(Math.hypot(f.feet.x - fingers.x - x - .22, fingers.z - .42)).toBeCloseTo(.04, 2)
      const feet = ['LeftFoot', 'RightFoot'].map(name => joint(name).sub(new Vector3(f.feet.x, 0, 0)))
      expect(Math.min(...feet.map(p => p.y))).toBeCloseTo(ground, 3)
      expect(feet[0].x).toBeGreaterThan(feet[1].x)
      if (prev.some((p, i) => p.distanceTo(feet[i]) < .001)) still++
      prev = feet
    }
    expect(still).toBeGreaterThan(.75 * control.frames)
  })

  it('keeps both hands on a wheel through a turn, hold and reverse', async () => {
    const grips = [1, -1].map(side => ({ at: [.21 * side, 1.22, .41], axis: [0, 1, 0], back: [side, 0, 0], radius: .026 }))
    const def = { axis: [0, 0, 1], pivot: [0, 1.22, .41], range: [-40, 40], grips }
    const clip = bake('makeControl(' + JSON.stringify(def) + ').poses()')
    const wheel = makeControl(def)
    const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
    const mixer = new AnimationMixer(scene)
    mixer.clipAction(animations[0]).setLoop(LoopOnce, 1).play()
    const joint = (name: string) => scene.getObjectByName('Avatar_' + name)!.getWorldPosition(new Vector3())
    mixer.setTime(wheel.at(0).playbackTime)
    const feet = ['RightFoot', 'LeftFoot'].map(joint)
    for (const deg of [0, 18, 39, 39, 0, -24, -38, 12]) {
      const f = wheel.at(deg)
      mixer.setTime(f.playbackTime)
      for (const [i, side] of ['Right', 'Left'].entries()) {
        const { at, axis } = f.grips[side + 'Grip']
        const fingers = joint(side + 'HandMiddle2')
        expect(fingers.sub(new Vector3(...at)).cross(new Vector3(...axis)).length()).toBeCloseTo(.04, 2)
        expect(joint(side + 'Foot').distanceTo(feet[i])).toBeLessThan(.001)
      }
    }
  })

  it('leans toward a deep wheel without moving the grip or overriding an authored posture', () => {
    const def = { axis: [0, 0, 1], pivot: [0, 1.22, .53], range: [-50, 50],
      grips: [1, -1].map(side => ({ at: [.34 * side, 1.22, .53], axis: [0, 1, 0], back: [side, 0, 0], radius: .032 })) }
    const code = 'makeControl(' + JSON.stringify(def) + ').poses'
    expect(() => bake(code + '(() => ({ Spine: [10,0,0] }))')).toThrow(/out of reach/)
    expect(bake(code + '()').seconds).toBeCloseTo(2)
    def.grips[0].at[2] = 2
    expect(() => bake('makeControl(' + JSON.stringify(def) + ').poses()')).toThrow(/out of reach/)
  })

  it('follows a rotating handle throughout the exported clip', async () => {
    const def = { axis: [1,0,0], pivot: [.26,1.07,.4], keys: [[0,0],[.3,-36],[.5,-36],[.9,0]], contact: .3 }
    const clip = bake(`
      plant()
      const stroke = makeStroke(${JSON.stringify(def)})
      stroke.poses((t,f) => pose(t,{ offset:[0,-.04,0], Spine:[6,0,0],
        ...f.grip({at:[.26,1.27,.4],axis:[0,1,0],back:[1,0,0],radius:.027})
      }))`)
    const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
    const mixer = new AnimationMixer(scene)
    mixer.clipAction(animations[0]).setLoop(LoopOnce, 1).play()
    const joint = scene.getObjectByName('Avatar_RightHandMiddle2')!
    const stroke = makeStroke(def)
    for (let i = 0; i < clip.frames - 1; i++) {
      mixer.setTime(i / 30)
      const f = stroke.at(i / 30)
      const point = new Vector3().fromArray(f.point([.26,1.27,.4]))
      const axis = new Vector3().fromArray(f.direction([0,1,0]))
      point.x *= -1
      axis.x *= -1
      const radial = joint.getWorldPosition(new Vector3()).sub(point).cross(axis)
      expect(radial.length()).toBeCloseTo(.04, 2)
    }
  })

  it.each([.015, .031, .042])('wraps both hands around a %s m radius bar through a crouch and roll', async radius => {
    const clip = bake(`
      plant()
      for (const t of [0,.5,1]) {
        const back = t === .5 ? [0,.8,-.6] : [0,1,0]
        pose(t, { offset:[0,t===.5?-.11:-.04,0],
          LeftGrip:{at:[.23,1.31,.38], radius:${radius}, back},
          RightGrip:{at:[-.23,1.31,.38], radius:${radius}, back} })
      }`, true)
    const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
    const mixer = new AnimationMixer(scene)
    mixer.clipAction(animations[0]).play()
    const at = (name: string) => scene.getObjectByName('Avatar_' + name)!.getWorldPosition(new Vector3())
    for (let frame = 0; frame < clip.frames; frame++) {
      mixer.setTime(frame / 30)
      for (const side of ['Left', 'Right']) {
        const wrist = at(side + 'Hand')
        expect(wrist.x).toBeCloseTo(side === 'Left' ? .23 : -.23, 4)
        const center = new Vector3(wrist.x, 1.31, .38)
        for (const digit of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
          const points = [1,2,3,4].map(i => at(side + 'Hand' + digit + i).setX(wrist.x))
          for (let i = 1; i < points.length; i++) {
            const near = new Line3(points[i-1], points[i]).closestPointToPoint(center, true, new Vector3())
            expect(near.distanceTo(center)).toBeGreaterThanOrEqual(radius)
          }
          expect(points[3].distanceTo(center)).toBeLessThan(radius + .04)
          expect(points[3].y).toBeLessThan(points[0].y)
        }
      }
    }
  })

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

  it('keeps a vertical grip relative to a turning body and releases the fingers', async () => {
    const clip = bake(`
      pose(0,{})
      for (const sign of [-1,1]) pose(sign === -1 ? .3 : .7, {
        Hips:[0,sign*24,0],
        RightGrip:{from:"Hips",at:[-.23,.22,.35],axis:[0,1,0]}
      })
      pose(1,{})
    `, true)
    const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
    const hips = scene.getObjectByName('Avatar_Hips')!
    const rest = hips.getWorldQuaternion(new Quaternion()).invert()
    const mixer = new AnimationMixer(scene)
    mixer.clipAction(animations[0]).play()
    const at = (name: string) => scene.getObjectByName('Avatar_RightHand' + name)!.getWorldPosition(new Vector3())
    const span = () => at('Middle1').distanceTo(at('Middle4'))
    const open = span()
    for (let frame = 9; frame <= 21; frame++) {
      mixer.setTime(frame / 30)
      const center = new Vector3(-.23,.22,.35).applyQuaternion(hips.getWorldQuaternion(new Quaternion()).multiply(rest))
        .add(hips.getWorldPosition(new Vector3()))
      expect(at('Index1').y).toBeGreaterThan(center.y)
      expect(at('Pinky1').y).toBeLessThan(center.y)
      expect(at('Middle2').setY(center.y).distanceTo(center)).toBeCloseTo(.04, 2)
      expect(span()).toBeLessThan(open - .01)
    }
    mixer.setTime(.999)
    expect(span()).toBeCloseTo(open, 5)
  })

  it('suggests a reachable handle center in the original frame', () => {
    const grip = (at: string) => `for(const t of [0,1]) pose(t,{
      Spine:[12,15,0], LeftGrip:{at:${at},from:"Head",axis:[0,0,1],radius:.031}
    })`
    let message = ''
    try { bake(grip('[.23,-.4,2]')) } catch (error) { message = String(error) }
    expect(message).toContain('Left wrist out of reach')
    const suggestion = message.match(/at:(\[[^\]]+\])/)
    expect(suggestion).toBeTruthy()
    expect(() => bake(grip(suggestion![1]))).not.toThrow()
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
    ['pose(0,{RightGrip:{at:[0,1,0],radius:-1}})', /radius/],
    ['pose(0,{LeftGrip:{at:[0,1,0],axis:[0,0,0]}})', /axis/],
    ['pose(0,{LeftGrip:{at:[0,1,0],axis:[0,1,0],back:[0,1,0]}})', /parallel/],
    ['pose(0,{RightGrip:{at:[0,1,0]},RightReach:{at:[0,1,0]}})', /both/],
    ['pose(0,{LeftGrip:{at:[0,1,0]},LeftHandIndex2:[0,0,0]})', /finger/],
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
