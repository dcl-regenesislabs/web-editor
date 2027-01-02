export const MAX_CANOPY = 96
export const DISTRICT_WEATHER = ['clear', 'rain', 'leaves', 'snow', 'petals', 'motes', 'embers', 'dust', 'bubbles'] as const

export interface DistrictPoint {
  x: number
  z: number
  height: number
  radius: number
  name: string
  atmosphere?: AreaAtmosphere
}
export interface AreaAtmosphere {
  ground?: string
  path?: string
  ambient?: string
  brightness?: number
  mistColor?: string
  mist?: number
}
export interface Lot {
  x: number
  z: number
  width: number
  depth: number
  yaw: number
  floors: number
  variant: number
  height: number
}
export type DistrictLayer = 'ground' | 'street' | 'weather' | number

function field(value: unknown, fallback: number, low: number, high: number, key: string) {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isFinite(value) || value < low || value > high)
    throw Error(key + ' must be between ' + low + ' and ' + high)
  return value
}
function choice<const A extends readonly string[]>(v: unknown, list: A, key: string): A[number] {
  if (v === undefined) return list[0]
  if (typeof v !== 'string' || !list.includes(v)) throw Error('Choose ' + key + ' from ' + list.join(', '))
  return v
}
function color(value: unknown, fallback: string) {
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw Error('Use #rrggbb district colors')
  return value
}

const LANDS = ['hills', 'flat', 'dunes', 'ridges', 'terraces'] as const

function areaAtmosphere(value: unknown): AreaAtmosphere {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Use an object for area atmosphere.')
  const input: Record<string, unknown> = { ...value }
  const result: AreaAtmosphere = {}
  for (const key of ['ground', 'path', 'ambient', 'mistColor'] as const) {
    if (input[key] !== undefined) result[key] = color(input[key], '')
  }
  if (input.brightness !== undefined) result.brightness = field(input.brightness, 1, 0.2, 2, 'area brightness')
  if (input.mist !== undefined) result.mist = field(input.mist, 0, 0, 1, 'area mist')
  return result
}

function sunlight(value: unknown) {
  if (typeof value !== 'object' || !value || Array.isArray(value)) throw Error('sky.sun needs light settings')
  const sun: Record<string, unknown> = { ...value }
  if (sun.visible !== undefined && typeof sun.visible !== 'boolean') throw Error('sky.sun.visible must be a boolean')
  return {
    ...(sun.visible === undefined ? {} : { visible: sun.visible }),
    ...(sun.color === undefined ? {} : { color: color(sun.color, '') }),
    ...(sun.intensity === undefined ? {} : { intensity: field(sun.intensity, 1, 0, 65504, 'sky.sun.intensity') })
  }
}

function skyFields(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw Error('custom needs sky with zenith and horizon colors')
  return { ...value }
}

function cloudLayer(value: unknown) {
  if (typeof value !== 'object' || !value || Array.isArray(value)) throw Error('sky.clouds needs cloud settings')
  const clouds: Record<string, unknown> = { ...value }
  return {
    ...(clouds.color === undefined ? {} : { color: color(clouds.color, '') }),
    ...(clouds.opacity === undefined ? {} : { opacity: field(clouds.opacity, 1, 0, 1, 'sky.clouds.opacity') }),
    ...(clouds.speed === undefined ? {} : { speed: field(clouds.speed, 0.01, -Math.PI, Math.PI, 'sky.clouds.speed') })
  }
}

export function sceneSky(value: unknown) {
  const o = skyFields(value)
  if (o.zenith === undefined || o.horizon === undefined) throw Error('custom.sky needs zenith and horizon colors')
  return {
    zenith: color(o.zenith, ''),
    horizon: color(o.horizon, ''),
    ...(o.rim === undefined ? {} : { rim: color(o.rim, '') }),
    ...(o.nadir === undefined ? {} : { nadir: color(o.nadir, '') }),
    ...(o.clouds === undefined ? {} : { clouds: cloudLayer(o.clouds) }),
    mist: field(o.mist, 0.3, 0, 1, 'custom.sky.mist'),
    ...(o.mistColor === undefined ? {} : { mistColor: color(o.mistColor, '') }),
    ...(o.sun === undefined ? {} : { sun: sunlight(o.sun) }),
    stars: field(o.stars, 0, 0, 1, 'custom.sky.stars')
  }
}

export type SceneSky = ReturnType<typeof sceneSky>

export interface SceneLight { hour: number; ambient: string; brightness: number }

/** The hour that places the sun, and the light in the shadows. What the input leaves out stays as it is in `current`. */
export function sceneLight(input: Record<string, unknown>, current: SceneLight = { hour: 12, ambient: '#ffffff', brightness: 1 }): SceneLight {
  return {
    hour: field(input.hour, current.hour, 0, 24, 'hour'),
    ambient: color(input.ambient, current.ambient),
    brightness: field(input.brightness, current.brightness, 0.2, 2, 'brightness')
  }
}

function landFields(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw Error('custom is an object with ground and path colors')
  return { ...value }
}

export function districtSurfaces(value: unknown) {
  const o = landFields(value)
  if (o.ground === undefined || o.path === undefined) throw Error('custom needs ground and path colors')
  const given: Record<string, unknown> = typeof o.textures === 'object' && o.textures !== null ? { ...o.textures } : {}
  const textures: Partial<Record<'ground' | 'path' | 'rock', string>> = {}
  for (const key of ['ground', 'path', 'rock'] as const) {
    const name = given[key]
    if (name === undefined) continue
    if (typeof name !== 'string' || !/^[a-z-]{1,40}$/.test(name)) throw Error('Use library surface names in custom.textures')
    textures[key] = name
  }
  return {
    land: choice(o.land, LANDS, 'custom.land'),
    relief: field(o.relief, 1.2, 0, 4, 'custom.relief'),
    ...(o.wear === undefined ? {} : { wear: field(o.wear, 0.8, 0, 1, 'custom.wear') }),
    rim: field(o.rim, 4, 0, 14, 'custom.rim'),
    ...(o.skyline === undefined ? {} : { skyline: choice(o.skyline, SKYLINES, 'custom.skyline') }),
    ground: color(o.ground, ''),
    path: color(o.path, ''),
    ...(o.rock === undefined ? {} : { rock: color(o.rock, '') }),
    water: color(o.water, '#5fb0c8'),
    textures
  }
}

export type DistrictSurfaces = ReturnType<typeof districtSurfaces>

function customLand(value: unknown) {
  const surfaces = districtSurfaces(value)
  const sky = skyFields(landFields(value).sky)
  return { ...surfaces, sky: { ...sceneSky(sky), ...sceneLight(sky) } }
}

export function districtLight({ hour, ambient, brightness, ...sky }: SceneLight & SceneSky) {
  return { hour, ambient, brightness, sky }
}

export const LANDMARK_SHAPES = ['volcano', 'mesa', 'spire', 'crater'] as const
export const LAND_EDGES = ['rim', 'sea', 'drop', 'open'] as const
export const SKYLINES = ['coast', 'ridges', 'city', 'none'] as const
export const maxPathBend = (gap: number) => Math.min(Math.max(0, gap) * 0.2, 12)
export const MAX_PATH_GRADE = 0.4
export const DEFAULT_SEA_LEVEL = 3
export const SEA_CLEARANCE = 0.3

function gameMap(input: unknown, width: number, depth: number) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Supply a game map.')
  const map: Record<string, unknown> = { ...input }
  if (!Array.isArray(map.areas) || !map.areas.length || map.areas.length > 40) throw Error('Use 1–40 areas for outdoor play.')
  const names = new Map<string, DistrictPoint>()
  const areas: DistrictPoint[] = map.areas.map(a => {
    if (!a || typeof a.name !== 'string' || !a.name.trim() || names.has(a.name) ||
      ![a.x, a.z, a.radius, a.height].every(Number.isFinite)) throw Error('Each area needs a unique name, x, z, height and radius.')
    const area = { name: a.name, x: field(a.x, 0, 0, width, 'x'), z: field(a.z, 0, 0, depth, 'z'),
      height: field(a.height, 0, 0, 60, 'height'), radius: field(a.radius, 1, 1, 200, 'radius'),
      ...(a.atmosphere === undefined ? {} : { atmosphere: areaAtmosphere(a.atmosphere) }) }
    names.set(area.name, area)
    return area
  })
  if (map.edge === 'sea') {
    const minimum = DEFAULT_SEA_LEVEL + SEA_CLEARANCE
    const low = areas.filter(a => a.height < minimum).map(a => a.name)
    if (low.length) throw Error(`Raise ${low.join(', ')} to at least ${minimum} m above the parcel base for a sea edge.`)
  }
  const links = map.paths ?? areas.slice(1).map((a, i) => ({ from: areas[i].name, to: a.name }))
  if (!Array.isArray(links) || links.length > 100) throw Error('Use up to 100 paths.')
  const paths = links.map((p): { from: string; to: string; width?: number; bend?: number } => {
    const a = names.get(p?.from), b = names.get(p?.to)
    if (!a || !b || a === b) throw Error('Connect two different named areas in each path.')
    const gap = Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius
    if (Math.abs(a.height - b.height) > Math.max(0.1, gap) * MAX_PATH_GRADE)
      throw Error(`The path from ${a.name} to ${b.name} climbs too steeply. Allow at most 0.4 m per metre between area edges.`)
    const limit = maxPathBend(gap)
    return { from: a.name, to: b.name, ...(p.width === undefined ? {} : { width: field(p.width, 4, 1, 20, 'path width') }),
      ...(p.bend === undefined ? {} : { bend: field(p.bend, 0, -limit, limit, a.name + ' to ' + b.name + ' bend') }) }
  })
  const shapes = map.features ?? []
  if (!Array.isArray(shapes) || shapes.length > 12) throw Error('Use up to 12 terrain features.')
  const features = shapes.map(f => {
    if (!f || f.kind === undefined || ![f.x, f.z, f.radius, f.height].every(Number.isFinite)) throw Error('Supply kind, x, z, radius and height on each feature.')
    return { kind: choice(f.kind, LANDMARK_SHAPES, 'feature'), x: field(f.x, 0, 0, width, 'x'), z: field(f.z, 0, 0, depth, 'z'),
      radius: field(f.radius, 0, 2, 200, 'radius'), height: field(f.height, 0, 1, 80, 'height') }
  })
  const point = (v: unknown, fallback: number[]) => {
    if (v === undefined) return fallback
    if (!Array.isArray(v) || v.length !== 2 || !v.every(Number.isFinite)) throw Error('Use [x,z] for spawn and face.')
    return [Number(v[0]), Number(v[1])]
  }
  const first = areas[0]
  const spawn = point(map.spawn, [first.x, first.z])
  if (Math.hypot(spawn[0] - first.x, spawn[1] - first.z) > first.radius) throw Error('Keep spawn inside the first area.')
  const face = point(map.face, [spawn[0], spawn[1] + 3])
  if (spawn[0] === face[0] && spawn[1] === face[1]) throw Error('Face a point away from spawn.')
  return { areas, paths, features, winding: map.winding === undefined ? map.paths === undefined : map.winding === true,
    ...(map.spawnLift === undefined ? {} : { spawnLift: field(map.spawnLift, 0, 0, 60, 'spawnLift') }),
    ...(map.subjectSide === undefined ? {} : { subjectSide: choice(map.subjectSide, ['left', 'right'], 'subjectSide') }),
    spawn, face, ...(map.edge === undefined ? {} : { edge: choice(map.edge, LAND_EDGES, 'edge') }) }
}

export function districtSpec(input: unknown) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw Error('Supply district options')
  const o: Record<string, unknown> = { ...input }
  const layout = choice(o.layout, ['avenue', 'switchback', 'crescent'], 'layout')
  const setting = choice(
    o.setting ?? (layout === 'avenue' || (o.facade === 'brick' && o.roof === 'mansard') ? 'city' : 'village'),
    ['city', 'village', 'landscape'],
    'setting'
  )
  const urban = setting === 'city'
  const natural = setting === 'landscape'
  const approach = choice(o.approach, ['vista', 'near'], 'approach')
  const border = choice(o.border, ['none', 'flowers', 'ferns', 'fans', 'crystals'], 'border')
  const seed = field(o.seed, 1, 0, 2147483647, 'seed')
  if (!Number.isInteger(seed)) throw Error('Use an integer seed')
  const planned = o.map !== undefined
  if (planned && (!natural || !o.custom)) throw Error('A game map needs a custom landscape.')
  const width = field(o.width, 64, planned ? 8 : 48, planned ? 512 : 192, 'width')
  const depth = field(o.depth, 64, planned ? 8 : 56, planned ? 512 : 192, 'depth')
  const facade = choice(o.facade ?? (urban ? 'brick' : 'timber'), ['brick', 'timber', 'plaster'], 'facade')
  const roof = choice(o.roof ?? (urban ? 'mansard' : 'gable'), ['mansard', 'gable', 'swept', 'dome'], 'roof')
  const window = choice(o.window ?? (roof === 'swept' ? 'lattice' : 'arch'), ['arch', 'lattice', 'bay'], 'window')
  const theme = choice(
    o.theme,
    ['meadow', 'autumn', 'snow', 'spooky', 'desert', 'tropical', 'canyon', 'volcanic', 'alien'],
    'theme'
  )
  const weather = choice(o.weather, DISTRICT_WEATHER, 'weather')
  const rise = field(o.rise, urban || natural ? 0 : 3, 0, Math.min(10, depth * 0.08), 'rise')
  if (typeof o.pond !== 'boolean' && o.pond !== undefined) throw Error('pond is a boolean')
  return {
    seed,
    width,
    depth,
    layout,
    setting,
    approach,
    ...(approach === 'vista' && o.alignedEntry === true ? { alignedEntry: true } : {}),
    border,
    ...(o.canopy === undefined ? {} : { canopy: Math.round(field(o.canopy, 0, 0, MAX_CANOPY, 'canopy')) }),
    facade,
    roof,
    window,
    theme,
    weather,
    weatherIntensity: field(o.weatherIntensity, 0.5, 0.05, 1, 'weatherIntensity'),
    ...(o.weatherColor === undefined ? {} : { weatherColor: color(o.weatherColor, '') }),
    rise,
    pond: o.pond === true,
    radius: planned ? 7 : field(o.radius, 7, 4, Math.min(width * 0.18, depth * 0.15, 14), 'radius'),
    ...(planned ? { map: gameMap(o.map, width, depth) } : {}),
    density: field(o.density, urban ? 0.95 : 0.55, 0.25, 1, 'density'),
    wall: color(o.wall, facade === 'brick' ? '#dcac9c' : '#f9e5bd'),
    trim: color(o.trim, urban ? '#354252' : '#532e22'),
    tile: color(o.tile, urban ? '#465767' : '#46505b'),
    metal: color(o.metal, '#d69b50'),
    light: color(o.light, '#ffbb61'),
    ...(o.custom === undefined ? {} : { custom: customLand(o.custom) })
  }
}
export type DistrictSpec = ReturnType<typeof districtSpec>

export function planDistrict(input: unknown) {
  const spec = districtSpec(input)
  if (spec.map) {
    const { areas, spawn, spawnLift = 0, face, subjectSide } = spec.map
    const arrival = { ...areas[0], x: spawn[0], z: spawn[1], height: areas[0].height + spawnLift }
    const cameraTarget = { x: face[0], y: arrival.height + 1.25, z: face[1] }
    if (subjectSide) {
      const dx = face[0] - arrival.x, dz = face[1] - arrival.z
      const distance = Math.hypot(dx, dz)
      // Clear the avatar's shoulder and leave a small angular margin for more distant subjects.
      const turn = Math.asin(Math.min(0.9, 0.9 / distance + 0.14))
      const yaw = Math.atan2(dx, dz) + (subjectSide === 'right' ? -turn : turn)
      cameraTarget.x = arrival.x + Math.sin(yaw) * distance
      cameraTarget.y = arrival.height + Math.min(1.25, distance * 0.5)
      cameraTarget.z = arrival.z + Math.cos(yaw) * distance
    }
    return { spec, route: areas, arrival, cameraTarget,
      pathWidth: 4, lots: [] as Lot[], pond: undefined, entry: undefined, score: 0 }
  }
  const { width: w, depth: d, layout, seed, radius, rise, density, setting } = spec
  const urban = setting === 'city'
  const mid = w / 2,
    finish = spec.approach === 'near' ? d * 0.15 + radius + 10 + rise * 2.6 : d * 0.73
  const pathWidth = urban ? 8 : 3.8
  const start = d * 0.15
  function candidate(k: number) {
    let n = (seed + 1 + Math.imul(k, 12582917)) >>> 0
    function rand() {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0
      return n / 4294967296
    }
    const side = (k + seed) % 2 ? 1 : -1
    const bend =
      (layout === 'switchback' ? 0.144 : layout === 'avenue' ? 0.022 : urban ? 0.085 : 0.17) *
      (spec.approach === 'near' ? Math.min(w, 32) : w) *
      (0.7 + rand() * 0.3) *
      side
    const route: DistrictPoint[] = [{ name: 'Arrival', x: mid, z: start, height: 0, radius: 2.2 }]
    const end = finish - radius
    for (let i = 1; i <= 2; i++) {
      const t = i / 3
      route.push({
        name: 'Turn ' + i,
        x: mid + bend * (layout === 'switchback' && i === 2 ? -1 : 1),
        z: start + (end - start) * t,
        height: rise * t,
        radius: 1
      })
    }
    if (spec.alignedEntry) route.push({ name: 'Entry', x: mid, z: end - 1.5, height: rise, radius: 1 })
    route.push({ name: 'Landmark', x: mid, z: finish, height: rise, radius })
    const pond = spec.pond
      ? { name: 'Pond', x: mid - side * w * 0.29, z: d * 0.31, radius: Math.min(5, w * 0.09), height: 1.3, lake: true }
      : undefined
    const lots: Lot[] = []
    if (setting === 'landscape') return { route, pond, lots, score: 0 }
    const points = Array.from({ length: Math.ceil(d) + 1 }, (_, z) => districtSample(route, z))
    const test = (lot: Lot) => {
      const { x, z, width, depth, yaw } = lot
      const dx = (yaw ? depth : width) / 2 + 1.1,
        dz = (yaw ? width : depth) / 2 + 1.1
      if (x - dx < 0.5 || x + dx > w - 0.5 || z - dz < 0.5 || z + dz > d - 0.5) return false
      if (
        pond &&
        Math.hypot(Math.max(0, Math.abs(x - pond.x) - dx), Math.max(0, Math.abs(z - pond.z) - dz)) < pond.radius + 1
      )
        return false
      if (Math.hypot(Math.max(0, Math.abs(x - mid) - dx), Math.max(0, Math.abs(z - finish) - dz)) < radius + 0.7)
        return false
      for (let j = Math.floor(z - dz); j <= z + dz; j++) {
        if (j < finish && Math.abs(x - points[j].x) < dx + pathWidth / 2 + 0.6) return false
        if (j < finish && Math.abs(x - mid) < dx + 2.7) return false
      }
      return lots.every(
        (o) =>
          Math.abs(x - o.x) >= dx + (o.yaw ? o.depth : o.width) * 0.5 - 0.85 ||
          Math.abs(z - o.z) >= dz + (o.yaw ? o.width : o.depth) * 0.5 - 0.85
      )
    }
    const gap = urban ? 8 : 9
    for (const sign of [-1, 1]) {
      for (let row = 0; row < 2; row++) {
        for (let z = 6 + rand() * 2; z < finish + radius && lots.length < 28; z += gap + rand() * 1.35) {
          const sample = points[Math.round(z)]
          const depth = 4.6 + rand() * 1.6,
            width = 5.1 + rand() * 2.35
          const setback = pathWidth / 2 + depth / 2 + 2.25 + rand() * (urban ? 1 : 2.7) + row * 9.4
          const x = mid + sign * (setback + Math.max(0, (sample.x - mid) * sign))
          const floors = urban ? 2 + Math.floor(rand() * 3) + row : 1 + Math.floor(rand() * 1.65)
          const lot = {
            x,
            z,
            width,
            depth,
            yaw: (sign * Math.PI) / 2,
            floors,
            variant: Math.floor(rand() * 1000),
            height: sample.height
          }
          if ((rand() < density * (row ? 0.72 : 1) || !lots.some((v) => v.yaw === lot.yaw)) && test(lot)) lots.push(lot)
        }
      }
    }
    if (urban && spec.approach === 'near') {
      // The far parcel edge can be a full block away from the plaza.
      for (const offset of [0, -7.8, 7.8]) {
        const lot = {
          x: mid + offset,
          z: Math.min(d - 5.3, finish + radius + 7),
          width: 7.1,
          depth: 5.2,
          yaw: 0,
          floors: offset === 0 ? 4 : 2 + Math.floor(rand() * 2),
          variant: Math.floor(rand() * 1000),
          height: rise
        }
        if (test(lot)) lots.push(lot)
      }
    }
    for (let x = 6; x < w - 4 && lots.length < 32; x += 8.5) {
      const lot = {
        x,
        z: d - 5.3,
        width: 6.4,
        depth: 5.2,
        yaw: 0,
        floors: urban ? 2 + Math.floor(rand() * 3) : 1,
        variant: Math.floor(rand() * 1000),
        height: rise
      }
      if (Math.abs(x - mid) > 5 && rand() < density && test(lot)) lots.push(lot)
    }
    const visible = lots.filter((l) => l.z > start && l.z < finish && Math.abs(l.x - mid) < 17)
    const balance = Math.min(...[-1, 1].map((s) => visible.filter((l) => s * (l.x - mid) > 0).length))
    return { route, pond, lots, score: 4 * balance + visible.length + lots.length * 0.35 }
  }
  const candidates = Array.from({ length: 6 }, (_, i) => candidate(i))
  const best = candidates.reduce((a, b) => (a.score >= b.score ? a : b))
  best.lots.sort((a, b) => a.x - b.x || a.z - b.z)
  const focal = best.route[best.route.length - 1]
  const entry = spec.alignedEntry ? { x: focal.x, y: focal.height, z: focal.z - radius } : undefined
  const close = spec.approach === 'near'
  const distance = Math.min(spec.radius - 1.3, setting === 'landscape' ? 3.2 : 4.3)
  const arrival = close
    ? { ...best.route[0], x: focal.x + distance * 0.46, z: focal.z - distance, height: focal.height, radius: 0.65 }
    : best.route[0]
  const cameraTarget = close
    ? { x: arrival.x, y: focal.height + 1.25, z: focal.z }
    : { x: focal.x, y: focal.height + 3, z: focal.z }
  return { spec, pathWidth, ...best, arrival, cameraTarget, entry }
}
export type DistrictPlan = ReturnType<typeof planDistrict>

export function districtSample(route: DistrictPoint[], z: number) {
  const a = route[0],
    last = route[route.length - 1]
  if (z <= a.z) return { x: a.x, z, height: a.height }
  for (let i = 1; i < route.length; i++) {
    const b = route[i],
      p = route[i - 1]
    if (z > b.z) continue
    const t = (z - p.z) / (b.z - p.z),
      len = Math.hypot(b.x - p.x, b.z - p.z)
    const s = Math.min(1, Math.max(0, (t * len - p.radius) / (len - p.radius - b.radius)))
    return { x: p.x + (b.x - p.x) * t, z, height: p.height + (b.height - p.height) * s * s * (3 - 2 * s) }
  }
  return { x: last.x, z, height: last.height }
}

export function laneDistance(route: DistrictPoint[], x: number, z: number) {
  // Keep the arrival lane clear all the way to the parcel edge.
  let nearest = z < route[0].z ? (x - route[0].x) ** 2 : Infinity
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1], b = route[i]
    const dx = b.x - a.x, dz = b.z - a.z
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    nearest = Math.min(nearest, (x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2)
  }
  return Math.sqrt(nearest)
}

export function districtLamps({ route, pathWidth, spec, lots, pond }: DistrictPlan) {
  const target = route[route.length - 1]
  const lamps: { x: number; y: number; z: number; faceX: number; faceZ: number }[] = []
  if (spec.map) return lamps
  for (let z = route[0].z + 3; z < target.z - target.radius && lamps.length < 16; z += Math.max(4.5, spec.depth / 14)) {
    const at = districtSample(route, z)
    const i = route.findIndex(point => point.z >= z)
    const dx = route[i].x - route[i - 1].x, dz = route[i].z - route[i - 1].z
    const scale = (pathWidth / 2 + 0.8) / Math.hypot(dx, dz)
    for (const side of lamps.length % 2 ? [1, -1] : [-1, 1]) {
      const x = at.x + side * dz * scale, pz = z - side * dx * scale
      if (Math.min(x, spec.width - x, pz, spec.depth - pz) < 0.4 || laneDistance(route, x, pz) < pathWidth / 2 + 0.5) continue
      if (Math.hypot(x - target.x, pz - target.z) < target.radius + 0.4 || (pond && Math.hypot(x - pond.x, pz - pond.z) < pond.radius + 1)) continue
      if (lots.some(l => Math.abs(x - l.x) < (l.yaw ? l.depth : l.width) / 2 + 0.4 && Math.abs(pz - l.z) < (l.yaw ? l.width : l.depth) / 2 + 0.4)) continue
      if (lamps.some(l => Math.hypot(x - l.x, pz - l.z) < 1)) continue
      lamps.push({ x, y: at.height, z: pz, faceX: at.x, faceZ: z })
      break
    }
  }
  return lamps
}
