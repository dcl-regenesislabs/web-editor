import * as T from 'three'

type Axis = 'x' | 'y' | 'z'

export function expandVectorTracks(root: T.Object3D, clips: T.AnimationClip[]) {
  for (const clip of clips) {
    const channels = new Map<string, { rest: T.Vector3; tracks: Map<Axis, T.KeyframeTrack> }>()
    const whole = new Set<string>()
    const keep: T.KeyframeTrack[] = []
    for (const track of clip.tracks) {
      const binding = T.PropertyBinding.parseTrackName(track.name)
      const prop = binding.propertyName
      if ((prop !== 'position' && prop !== 'scale') || binding.objectName !== undefined) {
        keep.push(track)
        continue
      }
      const name = track.name.replace(/\[[^\]]+\]$/, '')
      const index = binding.propertyIndex
      if (index === undefined) {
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
