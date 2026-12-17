import * as THREE from 'three'
import { mergeStatic } from './build-passes'
import { rock } from './model-geometry'
import { scatteredTree, type TreeKind } from './model-nature'
import { terrainField, type TerrainOptions } from './model-terrain'
import { bridgeFrame } from './sky-islands'
import { terrainTheme } from './terrain-themes'

export function skyScenery(options: TerrainOptions & { theme?: string; cameraSide?: number[] }, leaves?: (kind: TreeKind, color?: string) => THREE.Material) {
  const { areas, segments, W, D, rand, along } = terrainField({ ...options, edge: 'open' })
  if (!areas.length || areas.some(a => a.height < 5)) throw Error('Sky scenery needs raised island clearings.')
  const theme = terrainTheme(options.theme)
  const group = new THREE.Group()
  const paint = (color: string, light = 0) => new THREE.MeshStandardMaterial({
    color, roughness: 0.8, emissive: color, emissiveIntensity: light
  })
  const mist = paint(theme?.colors.horizon ?? '#91badc', 0.22)
  const cloud = paint('#e1f1ff', 0.18)
  const bronze = paint('#c77c36'), timber = paint('#493344'), lamp = paint('#ffcf6b', 1.4)
  const stone = paint(theme?.colors.rock ?? '#585a78')
  const kind = theme?.tree ?? 'broadleaf'
  const foliage = leaves?.(kind, theme?.leaves) ?? paint(theme?.leaves ?? '#48865d')
  const accent = paint(options.theme === 'snow' ? '#edfaff' : options.theme === 'alien' ? '#72faff' : '#efac47')
  const puff = new THREE.SphereGeometry(1, 8, 5)
  const column = new THREE.CylinderGeometry(1, 1, 1, 6)
  const crag = rock({ detail: 1, size: [1.6, 1.2, 1.6] })
  const shard = new THREE.OctahedronGeometry()
  const add = (geometry: THREE.BufferGeometry, color: THREE.Material, x: number, y: number, z: number,
    rx: number, h: number, rz = rx) => {
    const mesh = new THREE.Mesh(geometry, color)
    mesh.position.set(x, y, z)
    mesh.scale.set(rx, h, rz)
    group.add(mesh)
    return mesh
  }

  const low = Math.min(...areas.map(a => a.height))
  const floor = new THREE.PlaneGeometry(W, D, 32, 32).rotateX(-Math.PI / 2)
  const vertices = floor.getAttribute('position')
  for (let i = 0; i < vertices.count; i++) {
    vertices.setY(i, 0.35 * Math.sin(vertices.getX(i) / 7) + 0.24 * Math.sin(vertices.getZ(i) / 6))
  }
  floor.computeVertexNormals()
  add(floor, mist, W / 2, 1, D / 2, 1, 1)
  const scale = Math.min(W, D) / 12
  for (let i = 0; i < 36; i++) {
    const r = scale * (0.4 + rand() * 0.58)
    const x = r * 2 + rand() * (W - 4 * r), z = r * 2 + rand() * (D - 4 * r)
    const h = Math.min(low - 3, r * (0.3 + rand() * 0.42))
    add(puff, i % 3 ? cloud : mist, x, 1, z, r * 1.55, h, r)
    for (let j = 0; j < 3; j++) {
      const angle = j * Math.PI / 2 + rand()
      add(puff, cloud, x + r * Math.cos(angle), 1, z + r * 0.74 * Math.sin(angle),
        r * 0.87, h * (0.38 + rand() * 0.58), r * 0.62)
    }
  }

  const clear = (x: number, z: number, r: number) =>
    segments.every(s => along(x, z, s).d > s.w / 2 + r + 2)
  for (const side of [-1, 1]) {
    for (const across of [true, false]) {
      const span = across ? W : D
      const count = Math.min(28, Math.ceil(span / (scale * 0.8)))
      for (let i = 0; i < count; i++) {
        const r = scale * (0.6 + rand() * 0.38)
        const t = r + (span - 2 * r) * i / (count - 1)
        const x = across ? t : side < 0 ? r : W - r
        const z = across ? side < 0 ? r : D - r : t
        if (!clear(x, z, r * 1.1) || areas.some(a => Math.hypot(x - a.x, z - a.z) < a.radius + r + 1)) continue
        const h = Math.min(26, r * (0.8 + 1.2 * rand()))
        add(puff, i % 3 ? cloud : mist, x, h * 0.4, z, r, h * 0.68)
        add(puff, cloud, x - r * 0.35, h * 0.58, z + r * 0.25, r * 0.59, h * 0.73)
      }
    }
  }
  const treeCount = Math.min(32, areas.length * 9)
  const treeDetail = Math.floor(30000 / treeCount)
  const view = new THREE.Vector2().fromArray(options.cameraSide ?? [0, 0]).normalize()
  for (const area of areas) {
    const { radius, height } = area
    const n = Math.min(Math.max(1, Math.floor(treeCount / areas.length)), Math.floor(radius * 0.95))
    const phase = rand() * Math.PI * 2
    for (let i = 0; i < n; i++) {
      const angle = phase + (i + 0.35 * rand()) * Math.PI * 2 / n
      const dx = Math.cos(angle), dz = Math.sin(angle)
      const x = area.x + dx * (radius - 1.8), z = area.z + dz * (radius - 1.8)
      if (area === areas[0] && view.lengthSq() && Math.abs((x - area.x) * view.y - (z - area.z) * view.x) < 4) continue
      if (!clear(x, z, 1.7)) continue
      const h = Math.min(6, radius / 2) * (0.5 + rand() * 0.5)
      add(crag, stone, x + 0.6 * dx, height, z + 0.6 * dz, 1, h * 0.22, 0.9)
      if (options.theme === 'alien' || options.theme === 'volcanic') {
        add(shard, i % 3 ? stone : accent, x, height + h * 0.3, z, 0.64, h * 0.66)
      } else {
        const tree = scatteredTree({ kind, height: h, width: Math.min(3.25, h * 0.8),
          trunkMaterial: timber, leafMaterial: foliage, seed: Math.floor(rand() * 1e6) }, treeDetail)
        tree.position.set(x, height - 0.04, z)
        group.add(tree)
      }
      add(shard, accent, x + dz * 0.66, height + 0.29, z - dx * 0.66, 0.21, 0.57)
    }
  }

  const bridges = segments.map(bridgeFrame)
  const spacing = Math.max(6, bridges.reduce((sum, b) => sum + b.run, 0) / 78)
  const up = new THREE.Vector3(0, 1, 0)
  for (const [index, { run, section }] of bridges.entries()) {
    const spans = Math.max(1, Math.round((run - 2) / spacing))
    for (const side of [-1, 1]) {
      let previous: THREE.Vector3 | undefined
      const edge = side * (segments[index].w / 2 + 0.16)
      for (let i = 0; i <= spans; i++) {
        const t = (1 + (run - 2) * i / spans) / run
        const [x, y, z] = section(t)(edge)
        if (Math.min(x, z, W - x, D - z) < 0.16) {
          previous = undefined
          continue
        }
        add(column, timber, x, y - 0.16, z, 0.13, 1.56)
        const [bx, by, bz] = section(t)(edge - side * 0.1, 0.22)
        add(column, bronze, bx, by, bz, 0.15, 0.16)
        add(column, bronze, x, y + 0.58, z, 0.15, 0.18)
        add(shard, lamp, x, y + 0.78, z, 0.12, 0.21)
        const end = new THREE.Vector3(x, y - 0.38, z)
        if (previous) {
          let last = previous
          for (let j = 1; j <= 4; j++) {
            const next = previous.clone().lerp(end, j / 4)
            next.y -= j * (4 - j) * 0.22
            const center = last.clone().lerp(next, 0.5)
            const cable = add(column, bronze, center.x, center.y, center.z, 0.062, last.distanceTo(next))
            cable.quaternion.setFromUnitVectors(up, next.clone().sub(last).normalize())
            last = next
          }
        }
        previous = end
      }
    }
  }
  mergeStatic(group, [], 2)
  return group
}
