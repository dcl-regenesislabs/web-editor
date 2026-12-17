import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Terrain, TerrainArea } from './model-terrain'

type Site = { x: number; z: number; yaw: number }

function outlets(ground: Terrain, area: TerrainArea, target: string, size: [number, number]) {
  const lanes = ground.trails.flatMap(t => {
    const point = t.from === area.name ? t.points[0] : t.to === area.name ? t.points.at(-1) : undefined
    if (!point) return []
    const direction = new THREE.Vector2(point[0] - area.x, point[2] - area.z).normalize()
    return [{ name: t.from === area.name ? t.to : t.from, direction, half: t.width / 2 }]
  })
  const lane = lanes.find(l => l.name === target)
  if (!lane || area.lake || area.radius < 5) return []
  const across = lane.half + 1.15
  const room = (area.radius - 0.65) ** 2 - across ** 2
  if (room < 2.5 ** 2) return []
  const along = Math.sqrt(room)
  const { x: dx, y: dz } = lane.direction
  const sites: Site[] = []
  for (const side of [-1, 1]) {
    const offset = new THREE.Vector2(dx * along + side * dz * across, dz * along - side * dx * across)
    if (lanes.some(l => l !== lane && offset.dot(l.direction) > 0 &&
      Math.abs(offset.cross(l.direction)) < l.half + 1.1)) continue
    const x = area.x + offset.x, z = area.z + offset.y
    if (Math.min(x, z, size[0] - x, size[1] - z) >= 1.2) sites.push({ x, z, yaw: Math.atan2(dx, dz) })
  }
  return sites
}

function emblem(sun: boolean) {
  const shape = new THREE.Shape()
  if (sun) {
    for (let i = 0; i < 16; i++) {
      const a = i * Math.PI / 8, r = i % 2 ? 0.36 : 0.61
      if (!i) shape.moveTo(r, 0)
      else shape.lineTo(r * Math.cos(a), r * Math.sin(a))
    }
  } else {
    shape.moveTo(0.3, 0.52)
    shape.bezierCurveTo(-0.71, 0.74, -0.71, -0.74, 0.3, -0.52)
    shape.bezierCurveTo(-0.19, -0.33, -0.19, 0.33, 0.3, 0.52)
  }
  shape.closePath()
  return new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false, curveSegments: 10 })
}

function standard(sun: boolean, trim: THREE.Material, dark: THREE.Material) {
  const group = new THREE.Group()
  group.userData.pennant = sun ? 'Sun' : 'Moon'
  function part(g: THREE.BufferGeometry, m: THREE.Material, y: number, z = 0) {
    // Static batching groups indexed and non-indexed geometry separately.
    const mesh = new THREE.Mesh(g.index ? g : mergeVertices(g), m)
    mesh.position.set(0, y, z)
    group.add(mesh)
  }
  part(new THREE.CylinderGeometry(0.075, 0.12, 4.2, 8), dark, 1.98)
  part(new THREE.CylinderGeometry(0.21, 0.32, 0.58, 8), dark, 0.23)
  for (const y of [0.5, 1.31, 3.96]) part(new THREE.CylinderGeometry(0.22, 0.22, 0.11, 8), trim, y)
  part(new THREE.OctahedronGeometry(0.22).scale(1, 1.6, 1), trim, 4.29)
  const banner = new THREE.Shape()
  banner.moveTo(-0.81, 0.92)
  banner.lineTo(0.81, 0.92)
  banner.lineTo(0.81, -0.9)
  banner.lineTo(0, -1.38)
  banner.lineTo(-0.81, -0.9)
  banner.closePath()
  part(new THREE.ExtrudeGeometry(banner, { depth: 0.1, bevelEnabled: false }), dark, 2.83, -0.21)
  part(new THREE.CylinderGeometry(0.072, 0.072, 2, 8).rotateZ(Math.PI / 2), trim, 3.77, -0.16)
  for (const side of [-1, 1]) {
    const stripe = new THREE.BoxGeometry(0.94, 0.13, 0.14)
    part(stripe.rotateZ(side * 0.53).translate(side * 0.4, 0, 0), trim, 1.83, -0.16)
    part(emblem(sun).rotateY(side === 1 ? 0 : Math.PI), trim, 2.85, side === 1 ? -0.105 : -0.215)
  }
  return group
}

export function markFork(ground: Terrain, areas: TerrainArea[], size: [number, number], names: string[]) {
  const [start, a, b] = names.map(name => areas.find(area => area.name === name))
  if (!start || !a || !b || new Set([start, a, b]).size !== 3) return
  const choices = [a, b].map(area => outlets(ground, start, area.name, size))
  const apart = (p: Site, q: Site) => Math.hypot(p.x - q.x, p.z - q.z) > 2.4
  const sites = choices.map((list, i) => list.filter(p => choices[1 - i].every(q => apart(p, q))))
  if (sites.some(list => !list.length)) return
  const dark = new THREE.MeshStandardMaterial({ color: '#152239', roughness: 0.65 })
  const placed: Site[] = []
  for (const [i, area] of [a, b].entries()) {
    const color = i ? '#38ecff' : '#ffb222'
    const trim = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.75 })
    const model = standard(i === 0, trim, dark)
    for (const site of [...sites[i], ...outlets(ground, area, start.name, size)]) {
      if (!placed.every(p => apart(p, site))) continue
      const post = model.clone()
      post.position.set(site.x, ground.heightAt(site.x, site.z), site.z)
      post.rotation.y = site.yaw
      placed.push(site)
      ground.group.add(post)
    }
  }
  const markers = ground.markerSites
  ground.markerSites = () => markers().filter(([x, , z]) => placed.every(p => Math.hypot(x - p.x, z - p.z) > 4))
  ground.pennants = true
}
