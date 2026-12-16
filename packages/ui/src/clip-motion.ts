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

export function preservesMotion(names: readonly unknown[], clips: readonly { name: string; changing?: boolean }[]) {
  const moving = new Set(clips.filter(c => c.changing).map(c => c.name))
  return names.every(name => typeof name === 'string' && moving.has(name))
}
