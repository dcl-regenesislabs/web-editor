import { Euler, Matrix4, Object3D, Quaternion, Vector3 } from 'three'
import { AVATAR_FPS, MAX_AVATAR_FRAMES, type FixedHands, type RigNode } from './protocol'
import { makeControl, makeStroke, type Control, type Stroke } from '../../../kit/runtime-modules/pure/stroke'
import { handleOffset } from '../../../kit/runtime-modules/pure/handGrip'

const degrees = Math.PI / 180
const rotation = (x: number, y: number, z: number) =>
  new Quaternion().setFromEuler(new Euler(x * degrees, y * degrees, z * degrees, 'YXZ'))

function triple(value: unknown, name: string): Vector3 {
  if (!Array.isArray(value) || value.length !== 3 || ![value[0], value[1], value[2]].every(Number.isFinite)) {
    throw Error(name + ' needs three finite numbers.')
  }
  return new Vector3().fromArray(value)
}

function basis(direction: Vector3, front: Vector3): Quaternion {
  const y = direction.clone().normalize().negate()
  const x = y.clone().cross(front).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)))
}

interface Target {
  anchor?: number
  at: Vector3
  toward?: boolean
  turn: Quaternion
  wrist?: Vector3
}

function grip(side: string, value: object, origin: Vector3[], index: (name: string) => number, turns: Map<number, Quaternion>) {
  const sign = side === 'Left' ? 1 : -1
  const radius = 'radius' in value ? value.radius : .025
  if (typeof radius !== 'number' || !Number.isFinite(radius) || radius <= 0) throw Error('Grip radius must be positive in metres.')
  const axis = triple('axis' in value ? value.axis : [-sign, 0, 0], 'Grip axis').normalize()
  if (!axis.lengthSq()) throw Error('Grip axis must point along the handle toward the thumb.')
  const back = 'back' in value ? triple(value.back, 'Grip back') :
    Math.abs(axis.y) > .95 ? new Vector3(sign, 0, 0) : new Vector3(0, 1, 0)
  const across = back.normalize().cross(axis)
  if (across.lengthSq() < 1e-8) throw Error('Grip back cannot be zero or parallel to its axis.')
  across.normalize()
  const turn = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(across, axis.clone().cross(across), axis))
  const fingerClearance = radius + .01
  const { reach, drop } = handleOffset(radius)
  const wrist = new Vector3(-sign * reach, drop, 0)
  const hand = side + 'Hand'
  const base = origin[index(hand)]
  // Wrap each phalanx tangent to the handle in the palm plane, with the thumb opposing the fingers.
  for (const digit of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
    const path = [1, 2, 3, 4].map(i => index(hand + digit + i))
    const point = origin[path[0]].clone().sub(base).add(wrist)
    let x = sign * point.x, y = point.y, previous = 0
    for (let i = 0; i < 3; i++) {
      const bone = origin[path[i + 1]].clone().sub(origin[path[i]])
      const length = Math.hypot(bone.x, bone.y)
      const tangent = Math.PI / 2 + Math.acos(Math.min(1, fingerClearance / Math.hypot(x, y)))
      const target = Math.atan2(y, x) + (digit === 'Thumb' ? tangent : -tangent)
      const start = previous + Math.atan2(bone.y, sign * bone.x)
      const delta = Math.atan2(Math.sin(target - start), Math.cos(target - start))
      const bend = Math.max((i === 2 ? -70 : -95) * degrees, Math.min(75 * degrees, delta))
      turns.set(path[i], rotation(0, 0, sign * bend / degrees))
      previous += bend
      const angle = start + bend
      x += length * Math.cos(angle)
      y += length * Math.sin(angle)
    }
  }
  return { turn, wrist }
}

function turnVector(from: Quaternion, to: Quaternion) {
  const q = from.clone().invert().multiply(to)
  const axis = new Vector3(q.x, q.y, q.z)
  const length = axis.length()
  if (length < 1e-9) return axis.set(0, 0, 0)
  return axis.multiplyScalar((q.w < 0 ? -2 : 2) * Math.atan2(length, Math.abs(q.w)) / length)
}

interface Pose {
  reaches: Map<string, Target>
  time: number
  offset: Vector3
  turns: Map<number, Quaternion>
}

export function sampleAvatar(code: string, rig: RigNode[], loop = false) {
  const nodes = rig.map(n => {
    const node = new Object3D()
    if (n.rotation) node.quaternion.fromArray(n.rotation).normalize()
    if (n.translation) node.position.fromArray(n.translation)
    if (n.scale) node.scale.fromArray(n.scale)
    return node
  })
  rig.forEach((n, i) => n.children?.forEach(child => nodes[i].add(nodes[child])))
  const origin = nodes.map(n => n.getWorldPosition(new Vector3()))
  const rest = nodes.map(n => n.getWorldQuaternion(new Quaternion()))
  const bones = new Map(rig.map((n, i) => [n.name, i]))
  const index = (name: string) => {
    const i = bones.get('Avatar_' + name)
    if (i === undefined) throw Error('Unknown avatar bone ' + name + '. See game-feel/avatar-motion.md.')
    return i
  }
  const hips = index('Hips')
  const root = nodes[hips].parent!
  const parents = nodes.map(n => nodes.indexOf(n.parent!))
  const keys: Pose[] = []
  const targets = new Map<string, Vector3>()
  const plant = (left = [0.089, 0, 0], right = [-0.089, 0, 0]) => {
    if (keys.length || targets.size) throw Error('Call plant once before the first pose.')
    targets.set('Left', triple(left, 'Left ankle [x,z,yaw]'))
    targets.set('Right', triple(right, 'Right ankle [x,z,yaw]'))
  }
  const pose = (time: number, angles: Record<string, unknown>) => {
    if (keys.length >= MAX_AVATAR_FRAMES || !Number.isFinite(time) || time * AVATAR_FPS > MAX_AVATAR_FRAMES - 1 + 1e-6 ||
      (keys.length === 0 ? time !== 0 : time <= keys[keys.length - 1].time)) {
      throw Error('Start at 0 and increase pose times in seconds, up to 299/30 seconds and 300 keys.')
    }
    if (!angles || typeof angles !== 'object' || Array.isArray(angles)) throw Error('Use pose(seconds, { Bone: [x,y,z] }).')
    const turns = new Map<number, Quaternion>()
    const reaches = new Map<string, Target>()
    const offset = triple(angles.offset ?? [0, 0, 0], 'offset')
    for (const [key, value] of Object.entries({ LeftArm: [0, 0, -78], RightArm: [0, 0, 78], ...angles })) {
      if (key === 'offset') continue
      const foot = key === 'LeftFootReach' || key === 'RightFootReach'
      if (foot || key === 'LeftReach' || key === 'RightReach' || key === 'LeftGrip' || key === 'RightGrip') {
        const holding = key.endsWith('Grip')
        const side = key.startsWith('Left') ? 'Left' : 'Right'
        const slot = foot ? side + 'Foot' : side
        if (foot && targets.size) throw Error('Omit plant when using ' + key + '.')
        if (reaches.has(slot)) throw Error('Cannot use both ' + side + 'Reach and ' + side + 'Grip in one pose.')
        if (holding && Object.keys(angles).some(name => name.startsWith(side + 'Hand') && name !== side + 'Hand'))
          throw Error(key + ' controls the fingers.')
        if (!value || typeof value !== 'object') throw Error(key + ' needs {at:[x,y,z]} in metres.')
        const toward = 'toward' in value
        if (toward && (foot || holding || 'at' in value)) throw Error('Use toward only for a free hand. Use at alone for contact.')
        if (foot && ['UpLeg', 'Leg', 'Foot'].some(joint => side + joint in angles)) throw Error(key + ' controls the thigh, shin and foot.')
        if (!foot && ['Arm', 'ForeArm', 'Hand'].some(joint => side + joint in angles)) throw Error(key + ' controls the arm, forearm and hand.')
        const from = 'from' in value ? value.from : 'Ground'
        if (from !== 'Ground' && from !== 'Head' && from !== 'Hips') throw Error(key + ' needs from set to Ground, Head or Hips.')
        const at = toward ? triple(value.toward, key + '.toward') : triple('at' in value && value.at, key + '.at')
        const target = { anchor: from === 'Ground' ? undefined : index(from), at, toward }
        if (holding) {
          if ('turn' in value) throw Error(key + ' uses axis and back to orient the hand.')
          reaches.set(side, { ...target, ...grip(side, value, origin, index, turns) })
        } else {
          const { x, y, z } = triple('turn' in value ? value.turn : [0, foot ? 0 : side === 'Right' ? 90 : -90, 0], key + '.turn')
          reaches.set(slot, { ...target, turn: rotation(x, y, z) })
        }
        continue
      }
      if (targets.size && /^(Left|Right)(UpLeg|Leg|Foot|ToeBase)$/.test(key)) throw Error('plant controls ' + key + '. Move the hips or omit plant.')
      const { x, y, z } = triple(value, key)
      turns.set(index(key), rotation(x, y, z))
    }
    keys.push({ time, offset, turns, reaches })
  }
  function poseStroke(definition: Stroke) {
    const stroke = makeStroke(definition)
    const frames = Math.round(stroke.seconds * AVATAR_FPS)
    if (frames < 1 || frames >= MAX_AVATAR_FRAMES) throw Error('Use 1–299 frame intervals for an avatar stroke.')
    function poses(draw: (t: number, frame: ReturnType<typeof stroke.at>) => void) {
      // Sample the arc at export cadence. Interpolating only the ends cuts through the handle.
      for (let i = 0; i <= frames; i++) {
        const t = stroke.seconds * i / frames
        draw(t, stroke.at(t))
      }
    }
    return { ...stroke, poses }
  }
  let autoStance = false
  const steps: { left: Vector3; right: Vector3 }[] = []
  function poseControl(definition: Control) {
    const control = makeControl(definition)
    const [min, max] = definition.range
    function poses(body?: (f: ReturnType<typeof control.at>) => Record<string, unknown>) {
      if (keys.length) throw Error('Use one control per animation.')
      autoStance = !body
      if (!targets.size) plant([.16, 0, 0], [-.16, 0, 0])
      for (let i = 0; i <= control.frames; i++) {
        const f = control.at(min + (max - min) * i / control.frames)
        const { x, z } = f.feet
        if (definition.travel) {
          // Index steps by displacement so reversing mid-stride retraces the planted contacts.
          const span = Math.abs(f.value < 0 ? min : max)
          const phase = span ? Math.abs(f.value) / span * Math.ceil(span * definition.travel / .27) : 0
          const u = phase - Math.floor(phase)
          function foot(first: boolean) {
            const t = Math.max(0, Math.min(1, 2 * u - (first ? 0 : 1)))
            const shift = phase ? (t * t * (3 - 2 * t) - u) / phase : 0
            return new Vector3(-x * shift, .04 * Math.sin(t * Math.PI) ** 2, z * shift)
          }
          steps.push({ left: foot(x < 0), right: foot(x >= 0) })
        }
        pose(f.playbackTime, { offset: [0, definition.travel ? -.115 : -.05, 0], Spine: [10, 0, 0], ...body?.(f), ...f.grips })
      }
    }
    return { ...control, poses }
  }
  new Function('pose', 'plant', 'makeStroke', 'makeControl', code)(pose, plant, poseStroke, poseControl)
  if (keys.length < 2) throw Error('Give at least two timed poses, including the final pose.')
  const seconds = keys[keys.length - 1].time
  const count = Math.round(seconds * AVATAR_FPS) + 1
  if (count < 2) throw Error('An avatar clip needs at least one frame interval.')
  const joints = nodes.length - 1
  const samples = new Float32Array(count * (4 * joints + 3))
  const identity = new Quaternion()
  const deltas = rest.map(() => new Quaternion())
  const points = origin.map(p => p.clone())
  const edges = origin.map((p, i) => parents[i] < 0 ? p : p.clone().sub(origin[parents[i]]))

  const corrections: string[] = []
  function limb(side: string, arm: boolean) {
    const top = index(side + (arm ? 'Arm' : 'UpLeg'))
    const mid = index(side + (arm ? 'ForeArm' : 'Leg'))
    const tip = index(side + (arm ? 'Hand' : 'Foot'))
    const upper = edges[mid].length(), lower = edges[tip].length()
    const length = upper + lower
    const shoulder = parents[top]
    const lift = arm && !keys.some(key => key.turns.has(shoulder))
    const restPole = new Vector3(0, 0, arm ? -1 : 1)
    const fromA = basis(edges[mid], restPole).invert(), fromB = basis(edges[tip], restPole).invert()
    const label = side + (arm ? ' wrist' : ' foot')
    function solve(target: Target, weight: number, time: number, authored?: Target) {
      const start = points[top]
      const offset = target.wrist?.clone().applyQuaternion(target.turn)
      const dir = target.at.clone().sub(start)
      if (offset) dir.add(offset)
      if (lift && offset) {
        // Elevate the clavicle with the arm while keeping the handle fixed in space.
        const up = new Vector3(0, 1, 0).applyQuaternion(deltas[shoulder])
        const t = Math.min(1, Math.max(0, 2 * dir.dot(up) / length - 1))
        if (t > 0) {
          const angle = (side === 'Left' ? 25 : -25) * t * t * (3 - 2 * t) * weight
          deltas[shoulder].multiply(rotation(0, 0, angle))
          start.copy(edges[top]).applyQuaternion(deltas[shoulder]).add(points[shoulder])
          dir.copy(target.at).add(offset).sub(start)
        }
      }
      const dist = dir.length()
      // Grip coordinates are reported to the nearest millimetre.
      const tolerance = offset ? .0005 : 1e-5
      if (dist < 1e-6 || (weight === 1 && (dist > length + tolerance || dist < Math.abs(upper - lower)))) {
        const failure = label + ' out of reach at ' + time.toFixed(2) + ' s.'
        if (!authored) throw Error(failure + ' Adjust the target or hips.')
        const distance = Math.max(Math.abs(upper - lower) + .01, Math.min(dist, length - .01))
        if (dist < 1e-6) dir.set(0, 0, 1)
        const near = start.clone().addScaledVector(dir.normalize(), distance)
        if (offset) near.sub(offset)
        const anchor = authored.anchor
        if (anchor !== undefined) near.sub(points[anchor]).applyQuaternion(deltas[anchor].clone().invert())
        corrections.push(failure + ' Try at:[' + near.toArray().map(x => x.toFixed(3)).join(',') + '].')
        return
      }
      dir.normalize()
      // The elbow or knee lies on the circle where the two bone-length spheres meet.
      const reach = Math.min(dist, length)
      const along = (upper * upper - lower * lower + reach * reach) / (2 * reach)
      let bend: Vector3
      if (arm) {
        // Swing the elbow plane with the reach. Projecting a fixed pole flips at alignment.
        const forward = new Vector3(0, -.45, 1).normalize().applyQuaternion(deltas[shoulder])
        bend = new Vector3(side === 'Left' ? .8 : -.8, -1, -.45).normalize().applyQuaternion(deltas[shoulder])
          .applyQuaternion(new Quaternion().setFromUnitVectors(forward, dir))
      } else {
        const pole = targets.size ? restPole.clone().applyQuaternion(target.turn) : new Vector3(0, 1, 1).applyQuaternion(deltas[hips])
        bend = pole.addScaledVector(dir, -dir.dot(pole)).normalize()
      }
      if (bend.lengthSq() < .5) throw Error('Cannot determine bend direction for ' + label)
      const first = dir.clone().multiplyScalar(along).addScaledVector(bend, Math.sqrt(Math.max(0, upper * upper - along * along)))
      deltas[top].slerp(basis(first, bend).multiply(fromA), weight)
      deltas[mid].slerp(basis(dir.multiplyScalar(reach).sub(first), bend).multiply(fromB), weight)
      deltas[tip].slerp(target.turn, weight)
    }
    return { side, top, tip, length, solve }
  }

  const legs = [...targets].map(([side, target]) => {
    const leg = limb(side, false)
    const at = new Vector3(target.x, origin[leg.tip].y, target.y)
    return { ...leg, target: { at, turn: rotation(0, target.z, 0) } }
  })
  const reaches = [...new Set(keys.flatMap(k => [...k.reaches.keys()]))].map(slot => ({
    slot, ...limb(slot.replace('Foot', ''), !slot.endsWith('Foot'))
  }))
  function resolve({ anchor, at, turn, wrist, toward }: Target, chain: ReturnType<typeof limb>) {
    const point = at.clone()
    if (anchor !== undefined) point.applyQuaternion(deltas[anchor]).add(points[anchor])
    if (toward) {
      const start = points[chain.top]
      const distance = point.distanceTo(start)
      // Ease into full extension with continuous speed before blending to another target.
      const margin = chain.length * .15
      const excess = distance - (chain.length - margin)
      if (excess > 0) point.lerp(start, excess * excess / ((margin + excess) * distance))
    }
    return { at: point, turn: anchor === undefined ? turn.clone() : deltas[anchor].clone().multiply(turn), wrist }
  }

  function applyPose(start: Pose, end: Pose, u: number, before?: Pose, after?: Pose) {
    const mix = u * u * (3 - 2 * u)
    function progress(change: (a: Pose, b: Pose) => Vector3) {
      if (u <= 1e-8 || u >= 1 - 1e-8 || (!before && !after)) return mix
      const velocity = (a: Pose, b: Pose) => change(a, b).divideScalar(b.time - a.time)
      const v = velocity(start, end)
      const speed = v.length()
      if (!speed) return mix
      // Match the harmonic mean speed through passing keys. Holds and reversals still come to rest.
      const slope = (w: Vector3) => 2 * Math.max(0, v.dot(w)) / (speed * (speed + w.length()))
      const enter = before ? slope(velocity(before, start)) : 0
      const leave = after ? slope(velocity(end, after)) : 0
      return mix + u * (1 - u) * ((1 - u) * enter - u * leave)
    }
    const travel = progress((a, b) => b.offset.clone().sub(a.offset))
    const hip = start.offset.clone().lerp(end.offset, travel).add(origin[hips])
    function apply(i: number) {
      const parent = parents[i]
      if (i === hips) points[i].copy(hip)
      else points[i].copy(edges[i]).applyQuaternion(deltas[parent]).add(points[parent])
      const from = start.turns.get(i) ?? identity, to = end.turns.get(i) ?? identity
      const turn = from.equals(to) ? mix : progress((a, b) => turnVector(a.turns.get(i) ?? identity, b.turns.get(i) ?? identity))
      deltas[i].copy(from).slerp(to, turn).premultiply(deltas[parent])
      rig[i].children?.forEach(apply)
    }
    apply(hips)
    return { hip, apply, mix, progress }
  }

  // Check keys between frames too. Fit one stance to the whole sweep to avoid popping on reversal.
  for (let lean = 0; ; lean += 5) {
    corrections.length = 0
    for (const key of keys) {
      if (!key.reaches.size) continue
      if (lean) {
        key.turns.set(index('Spine'), rotation(10 + lean, 0, 0))
        key.offset.y -= .015
        key.offset.z += .015
      }
      applyPose(key, key, 0)
      for (const limb of reaches) {
        const reach = key.reaches.get(limb.slot)
        if (reach) limb.solve(resolve(reach, limb), 1, key.time, reach)
      }
    }
    if (!autoStance || !corrections.length || lean >= 20) break
  }
  if (autoStance && corrections.length) throw Error('Control grip out of reach. Bring the neutral grip and pivot closer, narrow the range or use more travel on a slide.')
  if (corrections.length) throw Error(corrections.join(' '))

  // A closed clip repeats its first pose at the end. Skip that duplicate when measuring speed.
  const previous = loop ? { ...keys[keys.length - 2], time: keys[keys.length - 2].time - seconds } : undefined
  const next = loop ? { ...keys[1], time: seconds + keys[1].time } : undefined
  const fixedHands: FixedHands = {}
  let key = 0
  for (let frame = 0; frame < count; frame++) {
    const time = seconds * (frame / (count - 1))
    while (key < keys.length - 2 && time > keys[key + 1].time) key++
    const start = keys[key], end = keys[key + 1]
    const u = (time - start.time) / (end.time - start.time)
    const { hip, apply, mix, progress } = applyPose(start, end, u, keys[key - 1] ?? previous, keys[key + 2] ?? next)
    if (legs.length === 2) {
      const [left, right] = legs
      const axis = points[left.top].clone().sub(points[right.top])
      const stance = left.target.at.clone().sub(right.target.at)
      // Assign the two contacts once. Swapping them mid-clip would teleport both feet.
      if (axis.dot(stance) < -1e-6) {
        if (frame > 0) throw Error('Hips turn across planted legs at ' + time.toFixed(2) + ' s. Reduce hip rotation or animate the steps.')
        const swap = left.target
        left.target = right.target
        right.target = swap
      }
    }
    for (const leg of legs) {
      const step = steps[frame]
      const target = step ? { ...leg.target, at: leg.target.at.clone().add(leg.side === 'Left' ? step.left : step.right) } : leg.target
      leg.solve(target, 1, time)
      rig[leg.tip].children?.forEach(apply)
    }
    for (const limb of reaches) {
      const a = start.reaches.get(limb.slot), b = end.reaches.get(limb.slot)
      const hand = limb.side === 'Left' ? 'left' : 'right'
      const held = limb.slot === limb.side && a && b && !a.toward && !b.toward && !!a.wrist === !!b.wrist
      if (limb.slot === limb.side && !held) delete fixedHands[hand]
      const source = a ?? b
      if (!source) continue
      const weight = a && b ? 1 : a ? 1 - mix : mix
      if (weight === 0) continue
      const target = resolve(source, limb)
      if (a && b) {
        const next = resolve(b, limb)
        const travel = progress((left, right) => {
          const p = left.reaches.get(limb.slot), q = right.reaches.get(limb.slot)
          return p && q && p.anchor === q.anchor ? q.at.clone().sub(p.at) : new Vector3()
        })
        target.at.lerp(next.at, travel)
        target.turn.slerp(next.turn, mix)
        if (target.wrist || next.wrist) target.wrist = (target.wrist?.clone() ?? new Vector3()).lerp(next.wrist ?? new Vector3(), mix)
      }
      limb.solve(target, weight, time)
      if (held) {
        // Only a contact held throughout the clip can anchor a stationary prop.
        const kind = target.wrist ? 'grip' : 'wrist'
        const at = [-target.at.x, target.at.y, target.at.z]
        const first = fixedHands[hand]
        if (!frame) fixedHands[hand] = { kind, at }
        else if (first && (first.kind !== kind || first.at.some((p,i) => Math.abs(p - at[i]) > .0005))) delete fixedHands[hand]
      }
      rig[limb.tip].children?.forEach(apply)
    }
    let track = 0
    for (let i = 0; i < nodes.length; i++) {
      if (parents[i] < 0) continue
      const parent = parents[i]
      const local = deltas[parent].clone().multiply(rest[parent]).invert().multiply(deltas[i]).multiply(rest[i]).normalize()
      local.toArray(samples, (track++ * count + frame) * 4)
    }
    root.worldToLocal(hip).toArray(samples, joints * count * 4 + frame * 3)
  }
  return { samples, fixedHands: fixedHands.left || fixedHands.right ? fixedHands : undefined }
}
