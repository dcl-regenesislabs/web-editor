import { encodeGlb } from '../three/encode-glb'
import { AVATAR_FPS, MAX_AVATAR_FRAMES, type RigNode } from '../three/protocol'
import { composeWorld } from '../../../kit/runtime-modules/pure/worldTransform'

// Only the hash-verified kit template supplies the skeleton, bind matrices and track layout.
interface Template {
  asset: { generator: string }
  nodes: RigNode[]
  buffers: { byteLength: number }[]
  bufferViews: { byteOffset: number; byteLength: number }[]
  accessors: { count: number; type: string; max?: number[] }[]
  animations: { name: string; channels: { target: { node: number; path: string } }[] }[]
}

export function avatarTemplate(bytes: Uint8Array) {
  const size = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(12, true)
  const json: Template = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + size)))
  const channels = json.animations[0].channels
  const bones = channels.length - 1
  if (bones !== 62 || json.nodes.length !== bones + 1 || json.nodes[bones].name !== 'Armature' ||
    json.accessors.length !== bones + 3 || json.bufferViews.length !== json.accessors.length ||
    channels.some(({ target }, i) => i === bones
      ? target.path !== 'translation' || json.nodes[target.node].name !== 'Avatar_Hips'
      : target.path !== 'rotation' || target.node !== i)) throw Error('Unexpected avatar rig track layout.')
  const bind = bytes.subarray(28 + size, 28 + size + json.bufferViews[0].byteLength)

  function exportClip(name: string, samples: Float32Array, loop: boolean, joints?: string | string[]) {
    // Scripts run in a disposable worker. Never accept a container or file paths from it.
    if (!(samples instanceof Float32Array) || !(samples.buffer instanceof ArrayBuffer)) throw Error('Expected avatar samples.')
    const count = samples.length / (4 * bones + 3)
    if (!Number.isInteger(count) || count < 2 || count > MAX_AVATAR_FRAMES || !samples.every(Number.isFinite)) {
      throw Error('Invalid avatar sample count or non-finite coordinates.')
    }
    const seconds = (count - 1) / AVATAR_FPS
    const bin = new Uint8Array(bind.length + count * 4 + samples.byteLength)
    bin.set(bind)
    const times = new Float32Array(bin.buffer, bind.length, count)
    for (let i = 0; i < count; i++) times[i] = i / AVATAR_FPS
    new Float32Array(bin.buffer, bind.length + times.byteLength).set(samples)
    let offset = bind.length
    for (let i = 1; i < json.accessors.length; i++) {
      const accessor = json.accessors[i]
      const width = i === 1 ? 1 : i === bones + 2 ? 3 : 4
      if (accessor.type !== (width === 1 ? 'SCALAR' : 'VEC' + width)) throw Error('Unexpected avatar sample layout.')
      const view = json.bufferViews[i]
      view.byteOffset = offset
      view.byteLength = count * width * 4
      accessor.count = count
      if (width === 1) accessor.max = [seconds]
      else checkTrack(new Float32Array(bin.buffer, offset, count * width), width, loop)
      offset += view.byteLength
    }
    json.buffers[0].byteLength = bin.length
    json.asset.generator = 'Decentraland avatar motion'
    const clip = name.replace(/-/g, '_') + '_Avatar'
    json.animations[0].name = clip
    const path = (key: string) => jointPath(json.nodes, samples, count, key)
    const trace = typeof joints === 'string' ? path(joints) : undefined
    const traces = Array.isArray(joints) ? Object.fromEntries(joints.map(key => [key, path(key)])) : undefined
    return { bytes: encodeGlb(json, bin), clip, seconds, frames: count, trace, traces }
  }
  return { nodes: json.nodes, exportClip }
}

function jointPath(nodes: RigNode[], samples: Float32Array, count: number, joint: string) {
  const tip = nodes.findIndex(n => n.name === 'Avatar_' + joint)
  if (tip < 0) throw Error('Unknown contact joint ' + joint)
  const chain: number[] = []
  for (let i = tip; i >= 0; i = nodes.findIndex(n => n.children?.includes(i))) chain.unshift(i)
  const xyz = (v: ArrayLike<number>) => ({ x: v[0], y: v[1], z: v[2] })
  const hipTrack = (nodes.length - 1) * count * 4
  return Array.from({ length: count }, (_, frame) => {
    const { position: p } = composeWorld(chain.map(i => {
      const node = nodes[i], offset = (i * count + frame) * 4
      const [x, y, z, w] = i === nodes.length - 1 ? node.rotation! : samples.subarray(offset, offset + 4)
      const position = node.name === 'Avatar_Hips' ? samples.subarray(hipTrack + 3 * frame) : node.translation ?? [0, 0, 0]
      return { parent: 0, position: xyz(position), rotation: { x, y, z, w }, scale: xyz(node.scale ?? [1, 1, 1]) }
    }))
    // The pose rig has +X on the avatar's left. Scene coordinates have +X on the right.
    return [-p.x, p.y, p.z].map(n => Math.round(n * 1000) / 1000)
  })
}

function checkTrack(track: Float32Array, width: number, loop: boolean) {
  if (width === 4) {
    for (let i = 0; i < track.length; i += 4) {
      if (Math.abs(Math.hypot(track[i], track[i + 1], track[i + 2], track[i + 3]) - 1) > 1e-4) throw Error('Invalid avatar rotation.')
      if (i > 0 && track[i] * track[i - 4] + track[i + 1] * track[i - 3] + track[i + 2] * track[i - 2] + track[i + 3] * track[i - 1] < 0) {
        for (let k = i; k < i + 4; k++) track[k] = -track[k]
      }
    }
  } else if (track.some(value => Math.abs(value) > 1000)) throw Error('Keep the hips near the avatar. Use movement for travel.')
  if (loop) {
    const last = track.length - width
    const sign = width === 4 && track.subarray(0, width).reduce((sum, v, i) => sum + v * track[last + i], 0) < 0 ? -1 : 1
    for (let i = 0; i < width; i++) {
      if (Math.abs(track[i] - sign * track[last + i]) > 1e-4) throw Error('End a loop with the same pose and offset it started with.')
    }
  }
}
