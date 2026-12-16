import * as T from 'three'

type Axis = 'x' | 'y' | 'z'

function quaternionTrack(name: string, rest: T.Euler, times: number[], mode: T.InterpolationModes, sample: (time: number, pose: T.Euler) => void) {
  const keys: number[] = []
  const values: number[] = []
  const quaternion = new T.Quaternion()
  const pose = rest.clone()
  const start = rest.clone(), end = rest.clone()
  for (let i = 0; i < times.length; i++) {
    sample(times[i], end)
    if (i === 0) start.copy(end)
    const dx = end.x - start.x, dy = end.y - start.y, dz = end.z - start.z
    // glTF takes the shortest arc. Keep intermediate keys for spins and compound rotations.
    const angle = Math.abs(dx) + Math.abs(dy) + Math.abs(dz)
    const step = angle > Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) ? Math.PI / 24 : Math.PI / 2
    const segments = mode === T.InterpolateDiscrete ? 1 : Math.max(1, Math.ceil(angle / step))
    if (!Number.isFinite(angle) || keys.length + segments > 100000) throw Error('Invalid or excessive Euler keys on ' + name)
    for (let j = 1; j <= segments; j++) {
      const t = j / segments
      const time = j === segments ? times[i] : Math.fround(times[i - 1] + (times[i] - times[i - 1]) * t)
      if (!Number.isFinite(time) || (keys.length && time <= keys[keys.length - 1])) throw Error('Use distinct increasing times for ' + name)
      keys.push(time)
      pose.set(start.x + dx * t, start.y + dy * t, start.z + dz * t)
      quaternion.setFromEuler(pose).toArray(values, values.length)
    }
    start.copy(end)
  }
  return new T.QuaternionKeyframeTrack(name, keys, values, mode)
}

export function expandVectorTracks(root: T.Object3D, clips: T.AnimationClip[]) {
  for (const clip of clips) {
    const channels = new Map<string, { rest: T.Vector3 | T.Euler; tracks: Map<Axis, T.KeyframeTrack> }>()
    const whole = new Set<string>()
    const keep: T.KeyframeTrack[] = []
    for (const track of clip.tracks) {
      const binding = T.PropertyBinding.parseTrackName(track.name)
      const prop = binding.propertyName
      if (prop === 'quaternion') whole.add(track.name)
      if ((prop !== 'position' && prop !== 'scale' && prop !== 'rotation') || binding.objectName !== undefined) {
        keep.push(track)
        continue
      }
      const name = track.name.replace(/\[[^\]]+\]$/, '').replace(/\.rotation$/, '.quaternion')
      const index = binding.propertyIndex
      if (index === undefined) {
        if (prop === 'rotation') throw Error('Use rotation[x], rotation[y], rotation[z] or quaternion keys for ' + name)
        if (track.getValueSize() !== 3) throw Error('Use three values per key for ' + name)
        whole.add(name)
        keep.push(track)
        continue
      }
      const axis = ['x', 'y', 'z'][Number(index)] ?? index
      if ((axis !== 'x' && axis !== 'y' && axis !== 'z') || track.getValueSize() !== 1)
        throw Error('Use one value per axis key for ' + name)
      const node = T.PropertyBinding.findNode(root, binding.nodeName)
      if (!(node instanceof T.Object3D)) throw Error('Missing animation target: ' + binding.nodeName)
      const group = channels.get(name) ?? { rest: node[prop], tracks: new Map<Axis, T.KeyframeTrack>() }
      if (group.tracks.has(axis)) throw Error('Duplicate axis on ' + name)
      group.tracks.set(axis, track)
      channels.set(name, group)
    }
    if (!channels.size) continue
    for (const [name, { rest, tracks }] of channels) {
      if (whole.has(name)) throw Error('Combine the full vector and axis keys into one track for ' + name)
      const inputs = [...tracks.values()]
      const mode = inputs[0].getInterpolation()
      if (inputs.some((t) => t.getInterpolation() !== mode) || mode === T.InterpolateSmooth)
        throw Error('Use matching linear or step interpolation for ' + name)
      const times = [...new Set(inputs.flatMap((t) => Array.from(t.times)))].sort((a, b) => a - b)
      const Sample = mode === T.InterpolateDiscrete ? T.DiscreteInterpolant : T.LinearInterpolant
      const samplers = [...tracks].map(([axis, t]) => ({ axis, sample: new Sample(t.times, t.values, 1) }))
      if (rest instanceof T.Euler) {
        keep.push(quaternionTrack(name, rest, times, mode, (time, pose) => {
          for (const { axis, sample } of samplers) pose[axis] = sample.evaluate(time)[0]
        }))
        continue
      }
      const v = rest.clone()
      const values = times.flatMap((time) => {
        for (const { axis, sample } of samplers) v[axis] = sample.evaluate(time)[0]
        return v.toArray()
      })
      keep.push(new T.VectorKeyframeTrack(name, times, values, mode))
    }
    clip.tracks = keep
  }
}
