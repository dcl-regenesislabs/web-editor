import * as T from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { craft, prepareCraft } from '../craft'
import { mergeStatic, partNamer, toSceneAxes } from '../build-passes'
import { seededRandom } from '../model-geometry'

export const tau = Math.PI * 2
export const polar = (a, r, y = 0) => [Math.sin(a) * r, y, Math.cos(a) * r]
export function draw(plan, id) {
  const root = new T.Group(),
    clips = [],
    tracks = [],
    random = seededRandom((plan.seed + id.length * 63) | 0)
  const tools = craft(root, clips)
  const { mat, group, box, rod, ring, mesh } = tools
  const [accent, light, stone] = plan.palette
  const gold = mat('#eeb359', 'brass'),
    dark = mat('#283341', 'matte'),
    painted = mat(accent),
    rock = mat(stone, 'matte'),
    glow = mat(light, 'glow'),
    wood = mat('#79422b', 'leather', '#bd7444')
  const circle = (n, fn) => {
    for (let i = 0; i < n; i++) fn((i * tau) / n, i)
  }
  function around(p, n, r, y, fn) {
    circle(n, (a, i) => fn(group(p, polar(a, r, y), [0, a, 0]), i))
  }
  function drum(p, m, y, r, h, top = r, n = 32) {
    return rod(p, m, [0, y, 0], [0, y + h, 0], r, top, n)
  }
  function gear(p, r, teeth = 20) {
    ring(p, gold, [0, 0, 0], r, r * 0.084)
    drum(p, gold, -0.07 * r, 0.23 * r, 0.14 * r)
    around(p, 6, r * 0.52, 0, (g) => box(g, gold, [0, 0, 0], [r * 0.1, r * 0.085, r * 0.88], 0))
    around(p, teeth, r * 1.075, 0, (g) => box(g, gold, [0, 0, 0], [(r * 2.7) / teeth, r * 0.11, r * 0.17], 0))
  }
  function animate(p, axis, angles, cycles = 1) {
    if (!p.name) p.name = id + 'Joint' + tracks.length
    const times = [],
      values = [],
      initial = p.rotation.clone()
    for (let i = 0; i <= cycles * (angles.length - 1); i++) {
      times.push(i / (cycles * (angles.length - 1)))
      const rot = initial.clone()
      rot[axis] += angles[i === cycles * (angles.length - 1) ? angles.length - 1 : i % (angles.length - 1)]
      values.push(...new T.Quaternion().setFromEuler(rot).toArray())
    }
    tracks.push(new T.QuaternionKeyframeTrack(p.name + '.quaternion', times, values))
  }
  function spin(g, axis = 'y', speed = 1) {
    animate(
      g,
      axis,
      [0, 1, 2, 3, 4].map((i) => ((i * tau) / 4) * Math.sign(speed)),
      Math.abs(speed)
    )
  }
  // leaves are seen from both sides; the material they share with gears and rods is not
  const doubled = new Map()
  const twoSided = (m) => {
    if (m.side === T.DoubleSide) return m
    if (!doubled.has(m)) doubled.set(m, Object.assign(m.clone(), { side: T.DoubleSide }))
    return doubled.get(m)
  }
  function leaf(p, m, base, tip, width, bend) {
    const [x, y, z] = base,
      [u, v, w] = tip
    const dx = u - x,
      dz = w - z,
      len = Math.hypot(dx, dz) || 1
    const coords = [],
      indices = [],
      uvs = []
    for (let i = 0; i <= 8; i++) {
      const t = i / 8,
        b = Math.sin(t * Math.PI),
        r = width * (0.018 + b)
      for (let j = -1; j <= 1; j++) {
        coords.push(
          x + dx * t + (j * r * dz) / len,
          y + (v - y) * t + b * bend - Math.abs(j) * r * 0.3,
          z + dz * t - (j * r * dx) / len
        )
        uvs.push((j + 1) / 2, t)
      }
      const k = i * 3
      if (i) for (let j = k; j < k + 2; j++) indices.push(j - 3, j, j + 1, j - 3, j + 1, j - 2)
    }
    const geo = new T.BufferGeometry()
    geo.setIndex(indices)
    geo.setAttribute('position', new T.Float32BufferAttribute(coords, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    geo.computeVertexNormals()
    mesh(p, twoSided(m), geo)
  }
  async function finish(seconds = 8) {
    if (tracks.length) {
      for (const track of tracks) track.scale(seconds)
      clips.push(new T.AnimationClip('Motion', seconds, tracks))
    }
    root.updateMatrixWorld(true)
    mergeStatic(root, clips, 2)
    const scene = prepareCraft(root, clips)
    partNamer(id).nameAll(scene)
    toSceneAxes(scene, clips)
    const bytes = new Uint8Array(await new GLTFExporter().parseAsync(scene, { binary: true, animations: clips }))
    return { bytes, clips: clips.map(c => c.name) }
  }
  return {
    ...tools,
    root,
    gold,
    dark,
    painted,
    rock,
    glow,
    wood,
    random,
    circle,
    around,
    drum,
    gear,
    animate,
    spin,
    leaf,
    finish
  }
}
