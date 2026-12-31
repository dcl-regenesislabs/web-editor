import { readFileSync } from 'node:fs'
import { AnimationMixer, Line3, LoopOnce, type Object3D, Quaternion, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { describe, expect, it } from 'vitest'
import { inspectModel } from '../model-info'
import { sampleAvatar } from '../three/avatar-motion'
import { avatarTemplate } from './bake'
import { gripPose } from '../../../kit/runtime-modules/pure/handGrip'
import { makeControl, makeStroke } from '../../../kit/runtime-modules/pure/stroke'

const template = readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url))

function bake(code: string, loop = false) {
  const rig = avatarTemplate(template)
  const { samples, fixedHands } = sampleAvatar(code, rig.nodes, loop)
  return { ...rig.exportClip('low-reach', samples, loop), fixedHands }
}

async function playClip(clip: Pick<ReturnType<typeof bake>, 'bytes'>, loop = false) {
  const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
  const mixer = new AnimationMixer(scene)
  const action = mixer.clipAction(animations[0])
  if (!loop) action.setLoop(LoopOnce, 1)
  action.play()
  return { scene, mixer, action }
}

describe('avatar motion', () => {
  it('raises the shoulder for an overhead grip without sliding the hand or stretching the arm', async () => {
    const code = (height: number) => `
      for (const t of [0,.5,1]) pose(t,{
        LeftGrip:{at:[.06,${height},.08],radius:.03},
        RightGrip:{at:[-.06,1.94,.08],radius:.03},
        LeftLeg:[40+8*Math.cos(t*2*Math.PI),0,0]
      })
    `
    const clip = bake(code(1.98), true)
    expect(clip.fixedHands).toEqual({
      left: { kind: 'grip', at: [-.06,1.98,.08] },
      right: { kind: 'grip', at: [.06,1.94,.08] }
    })
    const { scene, mixer } = await playClip(clip, true)
    const at = (name: string) => scene.getObjectByName('Avatar_Left' + name)!.getWorldPosition(new Vector3())
    const height = at('Arm').y
    for (let frame = 0; frame <= 30; frame++) {
      mixer.setTime(frame / 30)
      expect(at('Arm').y).toBeGreaterThan(height + .03)
      expect(at('Hand').distanceTo(new Vector3(.06,2.026,.009))).toBeLessThan(.0001)
      expect(at('Arm').distanceTo(at('ForeArm'))).toBeCloseTo(.27324, 4)
    }
    expect(() => bake(code(2.4))).toThrow('Left wrist out of reach')
    expect(() => bake(code(1.98).replace('LeftGrip:', 'LeftShoulder:[0,0,0],LeftGrip:'))).toThrow('Left wrist out of reach')
  })

  it.each([
    ['right', -1, .02, undefined],
    ['left', 1, .035, { at: [.26, 1.22, .48], axis: [0, .985, .174], back: [-1, 0, 0] }]
  ] as const)('keeps a tool on the %s hand along the handle the pose grips', async (hand, side, radius, layout) => {
    const Side = hand === 'right' ? 'Right' : 'Left'
    // Rig coordinates: +X is the avatar's left. Two unrelated hand orientations.
    const grips = [
      { at: [side * .26, 1.22, .42], axis: [0, .985, .174], back: [side, 0, 0] },
      { at: [side * .1, 1.3, .45], axis: [side * -.6, 0, .8], back: [0, 1, 0] }
    ]
    // Playback resets after the last frame, so hold the second grip past its key.
    const clip = bake([...grips, grips[1]].map((g, t) => `pose(${t},${JSON.stringify({ [Side + 'Grip']: { ...g, radius } })})`).join('\n'))
    const { scene, mixer } = await playClip(clip)
    const held = gripPose(hand, { ...layout, radius })
    // The engine turns bone anchors half way round Y, and SDK space mirrors Z.
    const toWorld = (p: Vector3, bone: Object3D) => new Vector3(-p.x, p.y, p.z)
      .applyQuaternion(bone.getWorldQuaternion(new Quaternion())).add(bone.getWorldPosition(new Vector3()))
    const inModel = (p: Vector3) => p.applyQuaternion(new Quaternion().copy(held.rotation as Quaternion)).add(held.position as Vector3)
    const at = new Vector3(...(layout?.at ?? [0, 0, 0])), axis = new Vector3(...(layout?.axis ?? [0, 1, 0]))
    const back = new Vector3(...(layout?.back ?? [-side, 0, 0]))
    grips.forEach((g, t) => {
      mixer.setTime(t)
      scene.updateMatrixWorld(true)
      const bone = scene.getObjectByName('Avatar_' + Side + 'Hand')!
      const center = toWorld(inModel(at.clone()), bone)
      expect(center.distanceTo(new Vector3(...g.at))).toBeLessThan(.002)
      for (const [local, posed] of [[axis, g.axis], [back, g.back]] as const) {
        const end = toWorld(inModel(at.clone().add(local)), bone)
        expect(end.sub(center).angleTo(new Vector3(...posed))).toBeLessThan(.01)
      }
    })
  })

  it('drops a handle when the hand opens even if the wrist aims at the same point', () => {
    const clip = bake(`
      pose(0,{RightGrip:{at:[-.25,1.3,.3],radius:.03}})
      pose(.4,{RightReach:{at:[-.25,1.3,.3]}})
    `)
    expect(clip.fixedHands).toBeUndefined()
  })

  it('aims a free hand through a turning stance while reserving exact targets for contact', async () => {
    const guard = bake('for (const t of [0,.5]) pose(t,{RightReach:{toward:[-.17,1.52,.32]}})')
    expect(guard.fixedHands).toBeUndefined()
    const code = `
      plant([.035,-.36,72],[-.035,.36,38])
      for(const t of [0,.6,1.2]) pose(t,{
        offset:[0,t===.6?-.26:-.21,-.035],Hips:[0,53,0],Spine:[16,-24,0],Spine1:[7,-10,0],
        LeftReach:{from:'Hips',toward:[.63,.32,-.24]},RightReach:{from:'Hips',toward:[-.59,.41,.34]}
      })
    `
    const { scene, mixer } = await playClip(bake(code, true), true)
    const at = (name: string) => scene.getObjectByName('Avatar_' + name)!.getWorldPosition(new Vector3())
    const length = at('LeftArm').distanceTo(at('LeftForeArm')) + at('LeftForeArm').distanceTo(at('LeftHand'))
    for (let frame = 0; frame <= 36; frame++) {
      mixer.setTime(frame / 30)
      const aim = new Vector3(.63,.32,-.24).applyAxisAngle(new Vector3(0,1,0), 53*Math.PI/180).add(at('Hips'))
      const hand = at('LeftHand').sub(at('LeftArm'))
      expect(hand.angleTo(aim.sub(at('LeftArm')))).toBeLessThan(.001)
      expect(hand.length()).toBeLessThan(length)
      expect(hand.length()).toBeGreaterThan(length * .94)
    }
    expect(() => bake(code.replace(/toward:/g, 'at:'))).toThrow('Left wrist out of reach')
  })

  it('keeps the elbow on a continuous path as a throw crosses the bend direction', async () => {
    const clip = bake(`
      plant()
      for (const [t,yaw,x,y,z] of [[0,0,-.32,-.15,.23],[.17,50,-.65,.06,-.3],[.28,-12,-.39,.08,.62],[.41,-45,.24,.24,.53]])
        pose(t,{Spine:[10,yaw,0],RightReach:{from:'Hips',toward:[x,y,z]}})
    `)
    expect(clip.fixedHands).toBeUndefined()
    const { scene, mixer } = await playClip(clip)
    const elbow = scene.getObjectByName('Avatar_RightForeArm')!
    let previous = elbow.getWorldQuaternion(new Quaternion())
    for (let i = 1; i < clip.frames - 1; i++) {
      mixer.setTime(i / 30)
      const current = elbow.getWorldQuaternion(new Quaternion())
      expect(previous.angleTo(current)).toBeLessThan(Math.PI / 2)
      previous = current
    }
  })

  it('reaches a raised foothold with one leg while maintaining a handhold on the same side', async () => {
    const script = `
      for (const [t,h] of [[0,.18],[.3,.4],[.6,.53]]) {
        pose(t,{offset:[0,-.16,0],RightFootReach:{at:[-.17,h,.43]},RightReach:{at:[-.32,1.3,.32]}})
      }
    `
    const clip = bake(script)
    expect(clip.fixedHands).toEqual({ right: { kind: 'wrist', at: [.32,1.3,.32] } })
    const { scene, mixer } = await playClip(clip, true)
    mixer.setTime(.3)
    const at = (name: string) => scene.getObjectByName('Avatar_Right' + name)!.getWorldPosition(new Vector3())
    expect(at('Foot').distanceTo(new Vector3(-.17,.4,.43))).toBeLessThan(.001)
    expect(at('Hand').distanceTo(new Vector3(-.32,1.3,.32))).toBeLessThan(.001)
    mixer.setTime(10 / 30)
    expect(at('Foot').y).toBeGreaterThan(.414)
    expect(() => bake('plant();' + script)).toThrow(/plant/)
    expect(() => bake(script.replace('-.17,h', '-2,h'))).toThrow(/Right foot out of reach.*Try at/)
  })

  it('traces the exported toe in SDK metres through rotations and hip travel', async () => {
    const rig = avatarTemplate(template)
    const pose = 'pose(0,{});pose(.3,{offset:[.1,0,.2], Hips:[0,30,0],RightUpLeg:[-50,0,-35]})'
    const clip = rig.exportClip('strike', sampleAvatar(pose, rig.nodes).samples, false, 'RightToeBase')
    const { scene, mixer, action } = await playClip(clip)
    action.clampWhenFinished = true
    expect(clip.trace).toHaveLength(10)
    for (const [i, point] of clip.trace!.entries()) {
      mixer.setTime(i / 30)
      const toe = scene.getObjectByName('Avatar_RightToeBase')!.getWorldPosition(new Vector3())
      toe.x *= -1
      expect(toe.distanceTo(new Vector3().fromArray(point))).toBeLessThan(.001)
    }
  })

  it('keeps a stride moving across the loop boundary but eases into a single take', async () => {
    const code = `
      for (const [t, k] of [[0,0],[.3,1],[.6,0],[.9,-1],[1.2,0]])
        pose(t, { offset:[0,0,.12*k], RightUpLeg:[30*k,0,0] })
    `
    for (const loop of [true, false]) {
      const { animations } = await new GLTFLoader().parseAsync(bake(code, loop).bytes.buffer, '')
      const hips = animations[0].tracks.find(t => t.name === 'Avatar_Hips.position')!
      const leg = animations[0].tracks.find(t => t.name === 'Avatar_RightUpLeg.quaternion')!
      const hipAt = (i: number) => new Vector3().fromArray(hips.values, i * 3)
      const legAt = (i: number) => new Quaternion().fromArray(leg.values, i * 4)
      const step = (i: number) => hipAt(i).distanceTo(hipAt(i + 1))
      const turn = (i: number) => legAt(i).angleTo(legAt(i + 1))
      for (const change of [step, turn]) {
        expect(change(0)).toBeCloseTo(change(35), 4)
        if (loop) expect(change(0)).toBeCloseTo(change(18), 4)
        else expect(change(0)).toBeLessThan(change(18) / 2)
      }
    }
  })

  it('carries a strike through the windup keys and holds the contact pose on time', async () => {
    const clip = bake(`
      for (const [t, k] of [[0,0],[.3,1],[.6,2],[.9,2],[1.2,0]])
        pose(t, { offset:[0,0,.12*k], RightUpLeg:[0,0,-30*k] })
    `)
    const { scene, mixer } = await playClip(clip)
    const sample = (frame: number) => {
      mixer.setTime(frame / 30)
      return {
        hips: scene.getObjectByName('Avatar_Hips')!.getWorldPosition(new Vector3()),
        leg: scene.getObjectByName('Avatar_RightUpLeg')!.quaternion.clone()
      }
    }
    const start = sample(0), mid = sample(9), hit = sample(18)
    expect(start.hips.distanceTo(mid.hips)).toBeCloseTo(.12, 4)
    expect(start.leg.angleTo(hit.leg)).toBeCloseTo(Math.PI / 3, 4)
    for (const frame of [8, 10]) {
      const near = sample(frame)
      expect(near.hips.distanceTo(mid.hips)).toBeGreaterThan(.01)
      expect(near.leg.angleTo(mid.leg)).toBeGreaterThan(.045)
    }
    expect(sample(23).hips.distanceTo(hit.hips)).toBeLessThan(.0001)
    expect(sample(23).leg.angleTo(hit.leg)).toBeLessThan(.001)
  })

  it('keeps fingers on a sliding handle and a foot grounded through reversals', async () => {
    const def = { axis: [1, 0, 0], range: [-1.2, 1.2], travel: .85,
      grips: [{ at: [.22, 1.18, .42], axis: [0, 1, 0], back: [1, 0, 0], radius: .027 }] }
    const clip = bake('makeControl(' + JSON.stringify(def) + ').poses()')
    const control = makeControl(def)
    expect(clip.seconds).toBeCloseTo(control.seconds)
    const { scene, mixer } = await playClip(clip)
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
    const { scene, mixer } = await playClip(clip)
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
    const { scene, mixer } = await playClip(clip)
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
    const { scene, mixer } = await playClip(clip, true)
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
    const { scene, mixer } = await playClip(clip, true)
    const hips = scene.getObjectByName('Avatar_Hips')!
    const rest = hips.getWorldQuaternion(new Quaternion()).invert()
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

  it('accepts a grip rounded to the nearest millimetre at full extension', () => {
    const grip = (depth: number) => `for (const t of [0, .5]) pose(t, {
      offset:[0,-.11,-.1], Spine:[20,0,0], Spine1:[12,0,0],
      LeftGrip:{at:[.36,1.19,${depth}],axis:[1,0,0],back:[0,1,0]}
    })`
    expect(() => bake(grip(.52))).not.toThrow()
    expect(() => bake(grip(.521))).toThrow('Left wrist out of reach')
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
    const { scene, mixer, action } = await playClip(clip)
    expect(action.getClip().tracks).toHaveLength(63)
    action.clampWhenFinished = true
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
    const { scene, mixer } = await playClip(clip, true)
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
    const { scene, mixer } = await playClip(clip, true)
    const head = scene.getObjectByName('Avatar_Head')!
    const neutral = head.getWorldQuaternion(new Quaternion()).invert()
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
    ['pose(0,{RightGrip:{toward:[0,1,0]}})', /at/],
    ['pose(0,{LeftReach:{toward:[0,1,0],at:[0,1,0]}})', /toward/],
    ['pose(0,{LeftFootReach:{toward:[0,1,0]}})', /at/],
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
    const { samples } = sampleAvatar('pose(0,{});pose(.1,{})', rig.nodes)
    const exportSamples = (values: Float32Array) => rig.exportClip('pose', values, false)
    expect(() => exportSamples(samples.slice(1))).toThrow(/count/)
    expect(() => exportSamples(samples.slice().fill(0))).toThrow(/rotation/)
    expect(() => exportSamples(samples.slice().fill(NaN))).toThrow(/finite/)
    expect(() => exportSamples(samples.slice().fill(1e9, -1))).toThrow(/hips/)
  })
})
