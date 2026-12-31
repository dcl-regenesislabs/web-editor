import { readFileSync } from 'node:fs'
import { AnimationMixer, Quaternion, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { expect, it } from 'vitest'
import { CARRY, carryPoses, CONTROL_MOVES, guardPoses, movePoses, PEDAL, TOOL_MOVES, toolMove, type ToolMoveName } from '../../../contract/src/held-moves'
import { gripPose, palmPose } from '../../../kit/runtime-modules/pure/handGrip'
import { makeStroke } from '../../../kit/runtime-modules/pure/stroke'
import { sampleAvatar } from '../three/avatar-motion'
import { avatarTemplate } from './bake'

const template = readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url))
type Side = 'Left' | 'Right'

async function play(code: string, loop: boolean) {
  const rig = avatarTemplate(template)
  const { samples } = sampleAvatar(code, rig.nodes, loop)
  const clip = rig.exportClip('move', samples, loop)
  const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
  const mixer = new AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  const joint = (name: string) => scene.getObjectByName('Avatar_' + name)!
  const at = (name: string) => joint(name).getWorldPosition(new Vector3())
  function show(frame: number) {
    mixer.setTime(frame / 30)
    scene.updateMatrixWorld(true)
  }
  function bend(side: Side) {
    const hand = at(side + 'Hand')
    return at(side + 'HandMiddle1').sub(hand).angleTo(hand.clone().sub(at(side + 'ForeArm'))) * 180 / Math.PI
  }
  // Where the runtime puts a point of the held model, in SDK metres from the feet.
  function held({ position, rotation }: ReturnType<typeof gripPose>, point: number[]) {
    const p = new Vector3(...point).applyQuaternion(new Quaternion().copy(rotation as Quaternion)).add(position as Vector3)
    p.set(-p.x, p.y, p.z).applyQuaternion(joint('RightHand').getWorldQuaternion(new Quaternion())).add(at('RightHand'))
    return [-p.x, p.y, p.z]
  }
  return { frames: clip.frames, show, bend, held }
}

const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const names = Object.keys(TOOL_MOVES) as ToolMoveName[]

it.each(names.flatMap(name => [.015, .035].map(radius => [name, radius] as const)))('%s keeps the wrists straight and the tool on its contact path at radius %s', async (name, radius) => {
  const { right, left, stroke } = toolMove(name)
  const clip = await play(movePoses(name, radius), !stroke), guard = await play(guardPoses(name, radius), true)
  const grip = gripPose('right', { radius })
  const along = (length: number) => right.at.map((n, i) => n + right.axis[i] * length / Math.hypot(...right.axis))
  const path = stroke && makeStroke(stroke)
  // The supporting palm lies under a rifle's barrel, which bends it further than a fist on a shaft.
  const limit = name.endsWith('Rifle') ? 42 : 35
  guard.show(0)
  for (const frame of [0, clip.frames - 2]) {
    clip.show(frame)
    expect(apart(clip.held(grip, [0, .6, 0]), guard.held(grip, [0, .6, 0]))).toBeLessThan(.06)
  }
  for (let frame = 0; frame < clip.frames - 1; frame++) {
    clip.show(frame)
    for (const side of left ? ['Left', 'Right'] as const : ['Right'] as const) expect(clip.bend(side), side + ' at frame ' + frame).toBeLessThan(limit)
    for (const length of [0, .6]) {
      const expected = path ? path.at(frame / 30).point(along(length)) : along(length)
      expect(apart(clip.held(grip, [0, length, 0]), expected)).toBeLessThan(.02)
    }
  }
})

it.each([['Carry_Both_Hands', carryPoses(CARRY.width)], ['Carry_One_Hand', guardPoses('hold', .035)]])('ships %s for the Pickup Item from the current pose', (name, code) => {
  const rig = avatarTemplate(template)
  const { bytes } = rig.exportClip(name, sampleAvatar(code, rig.nodes, true).samples, true)
  expect(readFileSync(new URL(`../../../kit/prefabs/pickup-item/emotes/${name}_emote.glb`, import.meta.url)).equals(bytes)).toBe(true)
})

it.each([CARRY.min, CARRY.width, CARRY.max])('carries a %s m wide object level between both palms', async width => {
  const clip = await play(carryPoses(width), true)
  for (let frame = 0; frame < clip.frames - 1; frame += 10) {
    clip.show(frame)
    for (const side of ['Left', 'Right'] as const) expect(clip.bend(side)).toBeLessThan(40)
    for (const point of [[0, 0, 0], [0, .2, 0], [-width / 2, 0, 0]])
      expect(apart(clip.held(palmPose(width), point), CARRY.at.map((n, i) => n + point[i]))).toBeLessThan(.03)
  }
})

const gear = Object.entries(CONTROL_MOVES).map(([name, control]) => ({ name, code: `makeControl(${JSON.stringify(control)}).poses()`, hands: control.grips.length }))
it.each([...gear, { name: 'pedal', code: PEDAL.code, hands: 2 }])(
  '$name keeps the wrists straight through its whole range', async ({ code, hands }) => {
    const clip = await play(code, false)
    for (let frame = 0; frame < clip.frames - 1; frame++) {
      clip.show(frame)
      for (const side of hands === 2 ? ['Left', 'Right'] as const : ['Right'] as const) expect(clip.bend(side)).toBeLessThan(40)
    }
  })
