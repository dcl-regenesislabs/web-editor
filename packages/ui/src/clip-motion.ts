import { object } from '@dcl-editor/contract'
import { accessor } from './gltf-accessor'

type Row = Record<string, unknown>

// Unknown tracks (morphs, compressed data, splines) must not turn an uncertain clip into a static pose.
export function motionReader(gltf: Row, bin: Uint8Array) {
  let remaining = 100_000
  return (channel: Row, sampler: Row | undefined, count: unknown): boolean | undefined => {
    if (!sampler || !object(channel.target)) return
    if (sampler.interpolation !== undefined && sampler.interpolation !== 'LINEAR' && sampler.interpolation !== 'STEP') return
    const path = channel.target.path
    if (path !== 'translation' && path !== 'rotation' && path !== 'scale') return
    const rotation = path === 'rotation'
    const values = accessor(gltf, bin, sampler.output, rotation ? 'VEC4' : 'VEC3')
    if (!values || values.count !== count || values.count > remaining) return
    remaining -= values.count
    const first = Array.from({ length: rotation ? 4 : 3 }, (_, k) => values.read(0, k))
    if (!first.every(Number.isFinite)) return
    for (let i = 1; i < values.count; i++) {
      let same = true, opposite = rotation
      for (let k = 0; k < first.length; k++) {
        const value = values.read(i, k)
        if (!Number.isFinite(value)) return
        same &&= Math.abs(value - first[k]) < 1e-6
        opposite &&= Math.abs(value + first[k]) < 1e-6
      }
      if (!same && !opposite) return true
    }
    return false
  }
}

type Clip = { name: string; tracks: number; keyframes: number | null; changing?: boolean }

export function checkExport(clips: readonly Clip[], warnings: string[]) {
  for (const clip of clips) {
    if (!clip.tracks || !clip.keyframes) throw Error(`Clip "${clip.name}" exported no usable tracks. Bind its keys to named nodes in the exported hierarchy.`)
    if (clip.changing === false) warnings.push(`Clip "${clip.name}" is a fixed pose. Check that it should stay still.`)
  }
}

export function checkReviewedClips(previous: Row, clips: readonly Clip[]) {
  const names = new Set(clips.map(c => c.name))
  if (!Array.isArray(previous.clips) || previous.clips.some(name => !names.has(name))) {
    throw new Error('Visual edit lost an animation.')
  }
  if (Array.isArray(previous.moving) && !preservesMotion(previous.moving, clips)) {
    throw new Error('Visual edit lost motion in an existing animation.')
  }
}

export function preservesMotion(names: readonly unknown[], clips: readonly Clip[]) {
  const moving = new Set(clips.filter(c => c.changing).map(c => c.name))
  return names.every(name => typeof name === 'string' && moving.has(name))
}
