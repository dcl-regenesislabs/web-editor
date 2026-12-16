import * as T from 'three'
import { bounded, count, type Point3 } from './model-geometry'
import { point } from './craft-surfaces'
import { flipped, mergeParts } from './build-passes'
import { varies } from './geometry-audit'

const rests = new WeakSet<T.AnimationClip>()

// A resting pose can be declared before the clips that define its moving parts.
export function completeRestPoses(root: T.Group, clips: T.AnimationClip[]) {
  const idle = clips.filter(clip => rests.has(clip))
  if (!idle.length) return
  let moving = false
  const seen = new Set<string>()
  for (const clip of clips) {
    if (rests.has(clip)) continue
    for (const track of clip.tracks) {
      const { nodeName, propertyName } = T.PropertyBinding.parseTrackName(track.name)
      if (propertyName !== 'position' && propertyName !== 'quaternion' && propertyName !== 'scale') continue
      const node = T.PropertyBinding.findNode(root, nodeName)
      if (!(node instanceof T.Object3D)) continue
      moving ||= varies(track)
      if (seen.has(track.name)) continue
      const values = node[propertyName].toArray()
      const Track = propertyName === 'quaternion' ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack
      for (const rest of idle)
        rest.tracks.push(new Track(track.name, [0, rest.duration], [...values, ...values]))
      seen.add(track.name)
    }
  }
  if (!moving) throw Error('A rest pose needs another clip with moving parts')
  for (const rest of idle) rests.delete(rest)
}

type Axis = 'x' | 'y' | 'z'
export function motion(root: T.Group, clips: unknown[]) {
  let next = 0
  const named = (node: T.Object3D) => {
    if (!node.name) node.name = 'Joint' + ++next
    return node.name
  }

  function wave(group: T.Group, from: Point3, to: Point3, degrees = 12, axis: Axis = 'y', joints = 8) {
    count(joints, 'joints', 3, 32)
    return spine(
      group,
      Array.from({ length: joints }, (_, i) =>
        point(from)
          .lerp(point(to), i / (joints - 1))
          .toArray()
      ),
      degrees,
      axis
    )
  }

  function spine(group: T.Group, path: Point3[], degrees = 12, axis: Axis = 'y', lag = 5.5) {
    const joints = count(path.length, 'joints', 3, 32)
    bounded(lag, 'lag', -20, 20)
    bounded(degrees, 'degrees', -75, 75)
    if (!['x', 'y', 'z'].includes(axis)) throw Error('Bend axis must be x, y or z')
    const frame = group.parent
    if (!frame || group === root || !root.getObjectById(group.id)) throw Error('Rig a static group attached beneath root')
    const anchors = path.map(point)
    const segments = anchors.slice(1).map((end, i) => {
      const start = anchors[i],
        step = end.clone().sub(start)
      const squared = step.lengthSq()
      if (squared < 1e-12) throw Error('Spine endpoints must be distinct')
      return { start, step, squared }
    })
    root.updateMatrixWorld(true)
    if (frame.matrixWorld.determinant() === 0) throw Error('Rig before scaling a parent to zero')
    const inverse = root.matrixWorld.clone().invert()
    // Keep exported skins at scene level while the joints follow their moving parent.
    const toFrame = frame === root ? null : frame.matrixWorld.clone().invert().multiply(root.matrixWorld)
    const batches = new Map<T.Material, T.BufferGeometry[]>()
    group.traverse((node) => {
      if (!(node instanceof T.Mesh)) return
      if (Array.isArray(node.material) || node instanceof T.SkinnedMesh || node instanceof T.InstancedMesh)
        throw Error('wave needs static single-material meshes')
      const matrix = inverse.clone().multiply(node.matrixWorld)
      let geo = node.geometry.clone().applyMatrix4(matrix)
      if (matrix.determinant() < 0) geo = flipped(geo, false)
      const batch = batches.get(node.material) ?? []
      batch.push(geo)
      batches.set(node.material, batch)
    })
    if (batches.size === 0) throw Error('Add meshes before calling wave')
    const bones: T.Bone[] = []
    for (let i = 0; i < joints; i++) {
      const b = new T.Bone()
      named(b)
      b.position.copy(i === 0 ? anchors[0] : segments[i - 1].step)
      ;(bones[i - 1] ?? frame).add(b)
      bones.push(b)
    }
    root.updateMatrixWorld(true)
    const skeleton = new T.Skeleton(bones)
    const v = new T.Vector3(),
      delta = new T.Vector3()
    for (const [material, geos] of batches) {
      const g = mergeParts(geos),
        p = g.getAttribute('position')
      const indices = new Uint16Array(p.count * 4),
        weights = new Float32Array(p.count * 4)
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i)
        if (toFrame) v.applyMatrix4(toFrame)
        let nearest = Infinity,
          j = 0,
          blend = 0
        for (let k = 0; k < segments.length; k++) {
          const { start, step, squared } = segments[k]
          const t = T.MathUtils.clamp(delta.copy(v).sub(start).dot(step) / squared, 0, 1)
          const distance = delta.addScaledVector(step, -t).lengthSq()
          if (distance < nearest) {
            nearest = distance
            j = k
            blend = t
          }
        }
        weights[4 * i] = 1 - blend
        weights[4 * i + 1] = blend
        if (weights[4 * i]) indices[4 * i] = j
        if (weights[4 * i + 1]) indices[4 * i + 1] = j + 1
      }
      g.setAttribute('skinIndex', new T.BufferAttribute(indices, 4))
      g.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
      const mesh = new T.SkinnedMesh(g, material)
      root.add(mesh)
      mesh.bind(skeleton, root.matrixWorld)
    }
    frame.remove(group)
    return (phase: number) => {
      for (let i = 0; i < joints; i++) {
        const fraction = i / (joints - 1)
        bones[i].rotation[axis] =
          T.MathUtils.degToRad(degrees) * (0.07 + 0.93 * fraction * fraction) * Math.sin(phase - lag * fraction)
      }
    }
  }

  function loop(name: string, seconds: number, pose: 'rest' | ((radians: number) => void)): T.AnimationClip {
    bounded(seconds, 'duration', 0.05, 120)
    if (name && pose === 'rest') {
      const rest = new T.AnimationClip(name, seconds, [])
      rests.add(rest)
      clips.push(rest)
      return rest
    }
    if (!name || typeof pose !== 'function') throw Error('loop(name, seconds, radians => {...})')
    const frames = Math.min(96, Math.max(32, Math.ceil(seconds * 20)))
    const states: Array<{
      node: T.Object3D
      start: { position: T.Vector3; quaternion: T.Quaternion; scale: T.Vector3 }
      position: number[]
      rotation: number[]
      scale: number[]
    }> = []
    root.traverse((node) => {
      if (node !== root)
        states.push({
          node,
          start: { position: node.position.clone(), quaternion: node.quaternion.clone(), scale: node.scale.clone() },
          position: [],
          rotation: [],
          scale: []
        })
    })
    if (states.length * frames > 500000) throw Error('Group repeated static parts before sampling motion')
    const times = Array.from({ length: frames + 1 }, (_, i) => (seconds * i) / frames)
    const tracks: T.KeyframeTrack[] = []
    try {
      for (let i = 0; i <= frames; i++) {
        pose(i === frames ? 0 : (2 * Math.PI * i) / frames)
        for (const s of states) {
          s.position.push(...s.node.position.toArray())
          s.rotation.push(...s.node.quaternion.toArray())
          s.scale.push(...s.node.scale.toArray())
        }
      }
      for (const s of states) {
        for (const [prop, values, size] of [
          ['position', s.position, 3],
          ['quaternion', s.rotation, 4],
          ['scale', s.scale, 3]
        ] as const) {
          if (!values.every(Number.isFinite)) throw Error('Non-finite pose on ' + prop)
          const Track = prop === 'quaternion' ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack
          if (values.some((v, i) => Math.abs(v - values[i % size]) > 1e-6)) {
            tracks.push(new Track(named(s.node) + '.' + prop, times, values))
          } else if (s.start[prop].toArray().some((v, i) => Math.abs(v - values[i]) > 1e-6)) {
            const fixed = values.slice(0, size)
            tracks.push(new Track(named(s.node) + '.' + prop, [0, seconds], [...fixed, ...fixed]))
          }
        }
      }
    } finally {
      for (const { node, start } of states) {
        node.position.copy(start.position)
        node.quaternion.copy(start.quaternion)
        node.scale.copy(start.scale)
      }
    }
    if (!tracks.length) {
      if (/^(idle|rest)$/i.test(name)) return loop(name, seconds, 'rest')
      throw Error("Empty motion: change a child transform in the loop or use loop(name, seconds, 'rest') to restore another clip's pivots")
    }
    const clip = new T.AnimationClip(name, seconds, tracks)
    clips.push(clip)
    return clip
  }
  return {
    loop,
    wave,
    spine,
    limb: (parent: T.Object3D, start: Point3, knee: Point3, end: Point3) =>
      jointChain(parent, start, knee, end, T.Group)
  }
}

export function jointChain<N extends T.Object3D>(
  parent: T.Object3D,
  start: Point3,
  knee: Point3,
  end: Point3,
  Node: new () => N
) {
  const a = point(start),
    b = point(knee),
    c = point(end)
  const u = b.clone().sub(a),
    v = c.clone().sub(b)
  const len = u.length(),
    fore = v.length()
  if (Math.min(len, fore) < 1e-5) throw Error('Separate the limb joints')
  const upper = new Node(),
    lower = new Node(),
    foot = new Node()
  upper.position.copy(a)
  lower.position.copy(u)
  foot.position.copy(v)
  parent.add(upper)
  upper.add(lower)
  lower.add(foot)
  const fallback = b.clone()
  const solve = (target: Point3, pole: Point3 = fallback.toArray()) => {
    const ray = point(target).sub(a)
    const d = T.MathUtils.clamp(ray.length(), Math.abs(len - fore) + 1e-7, len + fore)
    if (ray.lengthSq() < 1e-12) ray.copy(u)
    ray.normalize()
    const bend = point(pole).sub(a)
    bend.addScaledVector(ray, -ray.dot(bend))
    if (bend.lengthSq() < 1e-12) {
      bend.set(0, 1, 0)
      if (Math.abs(ray.y) > 0.95) bend.set(0, 0, 1)
      bend.addScaledVector(ray, -ray.dot(bend))
    }
    const reach = (len * len + d * d - fore * fore) / (2 * d)
    const mid = ray
      .clone()
      .multiplyScalar(reach)
      .addScaledVector(bend.normalize(), Math.sqrt(Math.max(0, len * len - reach * reach)))
    const tip = ray.multiplyScalar(d).sub(mid)
    upper.quaternion.setFromUnitVectors(u.clone().normalize(), mid.normalize())
    const world = new T.Quaternion().setFromUnitVectors(v.clone().normalize(), tip.normalize())
    lower.quaternion.copy(upper.quaternion).invert().multiply(world)
    foot.quaternion.copy(world).invert()
  }
  function step(phase: number, distance: number, lift: number, stance = 0.6) {
    bounded(stance, 'stance', 0.2, 0.85)
    const t = T.MathUtils.euclideanModulo(phase / (2 * Math.PI), 1)
    const swing = Math.max(0, (t - stance) / (1 - stance))
    const z = t < stance ? t / stance - 0.5 : 0.5 - T.MathUtils.smootherstep(swing, 0, 1)
    solve([c.x, c.y + lift * Math.sin(Math.PI * swing) ** 2, c.z + z * distance])
  }
  return { upper, lower, foot, solve, step }
}
