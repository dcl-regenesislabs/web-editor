import * as T from 'three'
import { jointChain } from './craft-motion'

export type Stride = (phase: number, distance: number, lift: number, stance: number) => void

export function bindLeg(
  root: T.Group,
  leg: T.Group,
  hide: T.Mesh,
  pad: T.Group,
  top: number,
  z: number,
  foot: number,
  hind: boolean,
  radius: number
): Stride {
  const pivot = new T.Bone()
  leg.add(pivot)
  const knee = top * 0.59
  const ankle = 0.076 * radius
  const chain = jointChain(pivot, [0, top, z], [0, knee, z + (hind ? -0.15 : 0.12)], [0, ankle, foot], T.Bone)
  chain.foot.add(pad)
  pad.position.set(0, -ankle, 0)
  const g: T.BufferGeometry = hide.geometry
  const p = g.getAttribute('position')
  const indices = new Uint16Array(p.count * 4),
    weights = new Float32Array(p.count * 4)
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i)
    const j = y > (top + knee) / 2 ? 0 : y > (knee + ankle) / 2 ? 1 : 2
    const center = [top, knee, ankle][j]
    const halfWidth = [0.18 * top, 0.14 * top, 0.04 * radius][j]
    const w = T.MathUtils.smoothstep(y, center - halfWidth, center + halfWidth)
    if (w) indices[i * 4] = j
    if (w < 1) indices[i * 4 + 1] = j + 1
    weights[i * 4] = w
    weights[i * 4 + 1] = 1 - w
  }
  g.setAttribute('skinIndex', new T.BufferAttribute(indices, 4))
  g.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
  root.updateMatrixWorld(true)
  g.applyMatrix4(root.matrixWorld.clone().invert().multiply(hide.matrixWorld))
  leg.remove(hide)
  const skin = new T.SkinnedMesh(g, hide.material)
  root.add(skin)
  skin.bind(new T.Skeleton([pivot, chain.upper, chain.lower, chain.foot]), root.matrixWorld)
  return chain.step
}
