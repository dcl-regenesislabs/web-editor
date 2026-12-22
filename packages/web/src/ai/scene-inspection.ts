import { object, planDistrict } from '@dcl-editor/contract'
import { Matrix, Quaternion, Vector3 } from '@dcl/sdk/math'
import { inspectModel } from '@ui/model-info'
import { generatedModelPath } from '@ui/ai/generated-model-path'
import { terrainHeight } from '../shell/terrain-height'
import { COMPOSITE_CANDIDATES, parseSceneJson } from '../shell/scene-json'

function pads(files: ReadonlyMap<string, Uint8Array>) {
  const source = files.get('models/src/terrain.js')
  if (!source) return []
  const line = new TextDecoder().decode(source.subarray(0, 32768)).split('\n')[0]
  const prefix = 'const district = '
  if (!line.startsWith(prefix)) return []
  try {
    return planDistrict(JSON.parse(line.slice(prefix.length))).route
  } catch {
    return []
  }
}

function vector(v: unknown, fallback: number) {
  if (v === undefined) return Vector3.create(fallback, fallback, fallback)
  if (!object(v)) return
  const { x, y, z } = v
  if (typeof x === 'number' && typeof y === 'number' && typeof z === 'number' && [x, y, z].every(Number.isFinite))
    return Vector3.create(x, y, z)
}

type Box = { id: string; min: Vector3.MutableVector3; max: Vector3.MutableVector3 }

function playerSightline(files: ReadonlyMap<string, Uint8Array>) {
  const scene = parseSceneJson(files.get('scene.json'))
  if (!scene || !Array.isArray(scene.spawnPoints)) return
  const point: unknown = scene.spawnPoints.find((p) => object(p) && p.default === true) ?? scene.spawnPoints[0]
  if (!object(point)) return
  const at = vector(point.position, 0),
    aim = vector(point.cameraTarget, 0)
  if (!at || !point.position) return
  const inside = ({ min, max }: Box) => at.x >= min.x && at.x <= max.x && at.z >= min.z && at.z <= max.z &&
    max.y > at.y + 0.45 && min.y < at.y + 1.75
  if (!aim || !point.cameraTarget) return { at, inside }
  const dx = aim.x - at.x,
    dz = aim.z - at.z,
    length = Math.hypot(dx, dz)
  if (!length) return { at, inside }
  const occluded = ({ min, max }: Box) => {
    if (max.y > at.y + 1.65 || min.y < at.y - 0.3) return false
    const x = (max.x + min.x) / 2 - at.x,
      z = (max.z + min.z) / 2 - at.z
    const along = (x * dx + z * dz) / length
    const across = Math.abs(x * dz - z * dx) / length
    const half = (Math.abs(dz) * (max.x - min.x) + Math.abs(dx) * (max.z - min.z)) / (2 * length)
    return along > 0 && along < 8 && across + half < 0.3 + along * 0.07
  }
  return { at, inside, occluded }
}

function overlap(a: Box, b: Box) {
  return (['x', 'y', 'z'] as const).every((axis) => {
    const size = Math.min(a.max[axis] - a.min[axis], b.max[axis] - b.min[axis])
    return Math.min(a.max[axis], b.max[axis]) - Math.max(a.min[axis], b.min[axis]) > Math.max(0.06, size * 0.8)
  })
}

export function sceneInspection(files: ReadonlyMap<string, Uint8Array>) {
  const path = COMPOSITE_CANDIDATES.find((p) => files.has(p))
  const scene = path && parseSceneJson(files.get(path))
  if (!scene || !Array.isArray(scene.components)) return { checked: false }
  const components = scene.components
  function records(key: string): Record<string, unknown> {
    const part: unknown = components.find((c) => object(c) && c.name === 'core::' + key)
    return object(part) && object(part.data) ? part.data : {}
  }
  const transforms = records('Transform')
  function world(id: string, depth = 0): Matrix.ReadonlyMatrix | undefined {
    if (depth > 32) return
    const row = transforms[id]
    if (!object(row) || !object(row.json)) return
    const pose = row.json
    const position = vector(pose.position, 0),
      scale = vector(pose.scale, 1),
      q = vector(pose.rotation, 0)
    const w = object(pose.rotation) ? pose.rotation.w : 1
    if (!position || !scale || !q || typeof w !== 'number' || !Number.isFinite(w)) return
    const local = Matrix.compose(scale, Quaternion.create(q.x, q.y, q.z, w), position)
    if (!pose.parent) return local
    const parent = typeof pose.parent === 'number' && world(String(pose.parent), depth + 1)
    return parent ? Matrix.multiply(local, parent) : undefined
  }
  const hints: string[] = []
  const boxes: Box[] = []
  const active = records('Animator')
  const cache = new Map<string, ReturnType<typeof inspectModel>>()
  const ground = pads(files)
  // a sky dome or a merged ground dressing spans the land, so its box says nothing about placement
  const scenery = (src: string) => {
    const model = generatedModelPath(src)
    const script = model && files.get('models/src/' + model.slug + '.js')
    return !!script && /\b(atmosphere|strew)\s*\(/.test(new TextDecoder().decode(script))
  }
  const sightline = playerSightline(files)
  let checked = 0,
    animated = 0,
    skipped = 0
  for (const [id, row] of Object.entries(records('GltfContainer'))) {
    if (!object(row) || !object(row.json)) continue
    const src = row.json.src
    if (typeof src !== 'string' || !/^models\/(?!terrain-|district-).+\.glb$/i.test(src)) continue
    if (checked >= 256 || (!cache.has(src) && cache.size >= 48)) {
      skipped++
      continue
    }
    const bytes = files.get(src)
    if (!bytes) {
      hints.push('#' + id + ' missing model')
      continue
    }
    let info = cache.get(src)
    if (!info) {
      try {
        info = inspectModel(bytes)
      } catch {
        hints.push('#' + id + ' unreadable model')
        continue
      }
      cache.set(src, info)
    }
    checked++
    const anim = active[id]
    const states = object(anim) && object(anim.json) ? anim.json.states : undefined
    if (info.animations.length) {
      animated++
      if (!Array.isArray(states) || !states.length)
        hints.push('#' + id + ' has clips without a saved Animator. Check script playback.')
    }
    if (
      Array.isArray(states) &&
      states.some((s) => object(s) && typeof s.clip === 'string' && !info.animations.includes(s.clip))
    )
      hints.push('#' + id + ' references an unknown clip')
    if (!info.bounds || scenery(src)) continue
    const m = world(id)
    if (!m) continue
    const min = Vector3.create(Infinity, Infinity, Infinity),
      max = Vector3.create(-Infinity, -Infinity, -Infinity)
    const { min: lo, max: hi } = info.bounds
    for (let i = 0; i < 8; i++) {
      const p = Vector3.transformCoordinates(
        { x: (i & 1 ? hi : lo).x, y: (i & 2 ? hi : lo).y, z: (i & 4 ? hi : lo).z },
        m
      )
      for (const axis of ['x', 'y', 'z'] as const) {
        min[axis] = Math.min(p[axis], min[axis])
        max[axis] = Math.max(p[axis], max[axis])
      }
    }
    const pad = ground.find(
      (p) =>
        Math.hypot(
          Math.max(Math.abs(max.x - p.x), Math.abs(min.x - p.x)),
          Math.max(Math.abs(max.z - p.z), Math.abs(min.z - p.z))
        ) < p.radius
    )
    if (pad && Math.abs(min.y - pad.height) > 0.12)
      hints.push('#' + id + ' base ' + (min.y - pad.height).toFixed(2) + ' m relative to ' + pad.name)
    const box = { id, min, max }
    if (sightline?.inside(box))
      hints.unshift('#' + id + ' bounds surround player spawn. Check clearance and the opening camera in Play.')
    else if (sightline?.occluded?.(box))
      hints.push('#' + id + ' may be hidden behind the player at spawn. Check from the starting camera.')
    const other = boxes.find((b) => overlap(b, box))
    if (other) hints.push('#' + id + ' and #' + other.id + ' overlap deeply')
    boxes.push(box)
  }
  if (sightline) {
    const y = terrainHeight(files, components)?.(sightline.at)
    if (y !== undefined && sightline.at.y < y - 0.01)
      hints.unshift('Spawn is below terrain at ' + y.toFixed(2) + ' m. Set sceneSettings spawnPoints above the surface before Play.')
  }
  return {
    checked,
    animated,
    skipped,
    hints: hints.slice(0, 8),
    ...(hints.length
      ? {
          review:
            'Static bounds and clip references only. Check supports, nesting and script-driven motion in Play before editing.'
        }
      : {})
  }
}
