import * as THREE from 'three'
import { keepUVs } from './model-geometry'
import type { Terrain, TerrainMaterials, terrainField } from './model-terrain'

type Field = ReturnType<typeof terrainField>
type Point = [number, number, number]

function surface(name: string, material: THREE.Material, group: THREE.Group) {
  const positions: number[] = [], uvs: number[] = []
  function triangle(a: Point, b: Point, c: Point) {
    const normal = THREE.Triangle.getNormal(new THREE.Vector3(...a), new THREE.Vector3(...b), new THREE.Vector3(...c), new THREE.Vector3())
    const vertical = Math.abs(normal.y) < Math.max(Math.abs(normal.x), Math.abs(normal.z))
    const across = vertical && Math.abs(normal.x) > Math.abs(normal.z) ? 2 : 0
    for (const p of [a, b, c]) {
      positions.push(...p)
      uvs.push(p[across] / 3, p[vertical ? 1 : 2] / 3)
    }
  }
  function finish() {
    if (!positions.length) return
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(keepUVs(geometry), material)
    mesh.name = name
    group.add(mesh)
  }
  return { triangle, finish }
}

export function bridgeFrame({ a, b, bend }: Field['segments'][number]) {
  const length = Math.hypot(b.x - a.x, b.z - a.z)
  const dx = (b.x - a.x) / length, dz = (b.z - a.z) / length
  const run = length - a.radius - b.radius
  function section(t: number, extension = 0) {
    const along = a.radius + run * t + extension
    const offset = bend * 16 * t * t * (1 - t) * (1 - t)
    const height = a.height + (b.height - a.height) * t * t * (3 - 2 * t) + 0.025
    return (side: number, drop = 0): Point => [
      a.x + dx * along + dz * (offset + side), height - drop, a.z + dz * along - dx * (offset + side)
    ]
  }
  return { run, section }
}

export function skyIslands(field: Field, materials: TerrainMaterials): Terrain {
  const { areas, segments, W, D, rand, steepestPath } = field
  const group = new THREE.Group()
  const ground = surface('Island tops', materials.ground, group)
  const rock = surface('Island cliffs', materials.rock, group)
  const path = surface('Bridge decks', materials.path, group)
  const sites: Point[] = []
  if (!areas.length || field.features.length) throw Error('Give sky islands named clearings and put landmarks on their tops.')
  for (const a of areas) {
    if (a.lake || a.footprint || a.height < 5 || a.radius < 5 || Math.min(a.x, a.z, W - a.x, D - a.z) < a.radius)
      throw Error('Fit circular sky islands within the site with height and radius of at least 5 m.')
    if (areas.some(b => a !== b && Math.hypot(a.x - b.x, a.z - b.z) < a.radius + b.radius + 3))
      throw Error('Leave at least 3 m of air between sky islands.')
    const center: Point = [a.x, a.height, a.z]
    const depth = Math.min(a.height - 1.5, a.radius * 0.95)
    const tip: Point = [a.x + a.radius * (rand() - 0.5) * 0.4, a.height - depth, a.z + a.radius * (rand() - 0.5) * 0.4]
    const n = 40
    const rings = Array.from({ length: n }, (_, i) => {
      const angle = 2 * Math.PI * i / n
      const point = (radius: number, drop: number): Point => [
        a.x + radius * Math.cos(angle), a.height - drop, a.z + radius * Math.sin(angle)
      ]
      return [point(a.radius, 0), point(a.radius * (0.91 + rand() * 0.09), depth * (0.08 + rand() * 0.08)),
        point(a.radius * (0.6 + rand() * 0.29), depth * (0.28 + rand() * 0.3)),
        point(a.radius * (0.24 + rand() * 0.29), depth * (0.61 + rand() * 0.3))]
    })
    for (let i = 0; i < n; i++) {
      const p = rings[i], q = rings[(i + 1) % n]
      ground.triangle(center, q[0], p[0])
      for (let r = 0; r < p.length - 1; r++) {
        const side = r === 0 ? ground : rock
        side.triangle(p[r], q[r], p[r + 1])
        side.triangle(q[r], q[r + 1], p[r + 1])
      }
      rock.triangle(p[3], q[3], tip)
    }
  }

  const trails = segments.map(segment => {
    const { a, b, w, bend } = segment
    const { run, section } = bridgeFrame(segment)
    if (run < 3 || Math.min(a.radius, b.radius) < w / 2 + 0.5)
      throw Error('Bridge two distinct islands with room for the full bridge width at each landing.')
    const samples = Math.ceil(Math.max(run / 20, Math.sqrt(16 * Math.abs(bend) / w), 1))
    const stride = Math.ceil(Math.max(4, run / 1.5) / samples)
    const steps = samples * stride
    const points: Point[] = []
    let previous: Point[] | undefined
    // A short flat overlap closes the gap at the chord of each circular landing.
    const overlap = (radius: number) => radius - Math.sqrt(radius ** 2 - (w / 2) ** 2) + radius * 0.004 + 0.05
    for (let i = -1; i <= steps + 1; i++) {
      const t = Math.max(0, Math.min(1, i / steps))
      const point = section(t, i < 0 ? -overlap(a.radius) : i > steps ? overlap(b.radius) : 0)
      const half = w / 2
      const row = [point(-half), point(half), point(half, 0.32), point(-half, 0.32)]
      if (row.some(([x, , z]) => x < 0 || z < 0 || x > W || z > D)) throw Error('Keep the whole sky bridge inside the scene.')
      if (previous) {
        for (let k = 0; k < 4; k++) {
          const j = (k + 1) % 4
          const surface = k === 0 ? path : rock
          surface.triangle(previous[k], row[k], previous[j])
          surface.triangle(previous[j], row[k], row[j])
        }
      }
      if (i === -1 || i === steps + 1) {
        const [a, b, c, d] = i < 0 ? row : [...row].reverse()
        rock.triangle(a, b, c)
        rock.triangle(a, c, d)
      }
      if (i >= 0 && i <= steps && i % stride === 0) points.push(point(0))
      if (i >= 2 && i <= steps - 2 && (i - 2) % 10 === 0) sites.push(point((i % 20 < 10 ? 1 : -1) * (half - 0.22)))
      previous = row
    }
    return { from: a.name, to: b.name, width: w, points }
  })
  ground.finish()
  rock.finish()
  path.finish()
  const ray = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0))
  function heightAt(x: number, z: number) {
    ray.ray.origin.set(x, 100, z)
    return ray.intersectObjects(group.children, false)[0]?.point.y ?? 0
  }
  return { group, trails, areas: areas.map(({ name, x, z, height }) => ({ name, x, z, height })),
    heightAt, steepestPath, markerSites: () => sites, sea: null }
}
