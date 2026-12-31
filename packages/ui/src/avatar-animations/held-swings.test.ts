import { readFileSync } from 'node:fs'
import { AnimationMixer, Quaternion, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { expect, it } from 'vitest'
import { GUARD_POSES, HELD_SWINGS, SWING_HANDLE, swingPoses, type HeldSwing } from '../../../contract/src/held-swings'
import { gripPose } from '../../../kit/runtime-modules/pure/handGrip'
import { makeStroke } from '../../../kit/runtime-modules/pure/stroke'
import { sampleAvatar } from '../three/avatar-motion'
import { avatarTemplate } from './bake'

const template = readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url))

async function play(code: string, loop: boolean) {
  const rig = avatarTemplate(template)
  const { samples } = sampleAvatar(code, rig.nodes, loop)
  const clip = rig.exportClip('swing', samples, loop)
  const { scene, animations } = await new GLTFLoader().parseAsync(clip.bytes.buffer, '')
  const mixer = new AnimationMixer(scene)
  mixer.clipAction(animations[0]).play()
  const joint = (name: string) => scene.getObjectByName('Avatar_Right' + name)!
  const at = (name: string) => joint(name).getWorldPosition(new Vector3())
  function show(frame: number) {
    mixer.setTime(frame / 30)
    scene.updateMatrixWorld(true)
  }
  function wrist() {
    const hand = at('Hand')
    return at('HandMiddle1').sub(hand).angleTo(hand.clone().sub(at('ForeArm'))) * 180 / Math.PI
  }
  // Where gripTool puts a point of the model, in SDK metres from the feet.
  const held = gripPose('right', { radius: SWING_HANDLE.radius })
  function tool(y: number) {
    const p = new Vector3(0, y, 0).applyQuaternion(new Quaternion().copy(held.rotation as Quaternion)).add(held.position as Vector3)
    p.set(-p.x, p.y, p.z).applyQuaternion(joint('Hand').getWorldQuaternion(new Quaternion())).add(at('Hand'))
    return [-p.x, p.y, p.z]
  }
  return { frames: clip.frames, show, wrist, tool }
}

const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const along = (length: number) => SWING_HANDLE.at.map((n, i) => n + SWING_HANDLE.axis[i] * length / Math.hypot(...SWING_HANDLE.axis))

it.each(Object.keys(HELD_SWINGS) as HeldSwing[])('%s keeps a straight wrist and carries the blade along its contact path', async name => {
  const stroke = makeStroke(HELD_SWINGS[name])
  const code = 'const stroke=makeStroke(' + JSON.stringify(HELD_SWINGS[name]) + ');' + swingPoses(name)
  const swing = await play(code, false), guard = await play(GUARD_POSES, true)
  guard.show(0)
  for (const frame of [0, swing.frames - 2]) {
    swing.show(frame)
    expect(apart(swing.tool(.9), guard.tool(.9))).toBeLessThan(.06)
  }
  for (let frame = 0; frame < swing.frames - 1; frame++) {
    swing.show(frame)
    expect(swing.wrist()).toBeLessThan(35)
    for (const length of [0, .9]) expect(apart(swing.tool(length), stroke.at(frame / 30).point(along(length)))).toBeLessThan(.02)
  }
})
