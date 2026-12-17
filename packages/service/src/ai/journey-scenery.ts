import { modelSlug, object } from '../../../contract/src/assistant.ts'
import { MAX_MODEL_COPIES } from '../../../contract/src/model-placement.ts'
import { hasRace } from './gameplay.ts'
import { hasTrails, type AreaOrigin, type RecordedDesign } from './game-plan.ts'
import type { CopyTarget } from './prefab-plan.ts'
import { position } from './placement-frame.ts'
import { type BrowserCall, ToolRefused } from './types.ts'

export function occupiedTargets(models: Record<string, unknown>[]) {
  const rows = models.flatMap(model => [model, ...(Array.isArray(model.also) ? model.also.filter(object) : [])])
  const slugs = new Set(rows.flatMap(row => [row.into, row.rootName, object(row.placePrefab) && row.placePrefab.name])
    .filter((name): name is string => typeof name === 'string').map(modelSlug))
  return { rows, slugs }
}

function raceRoutes(areas: AreaOrigin[], links: number[][]) {
  // Compare the first real fork, including any shared approach. Block U-turns through that approach.
  const blocked = new Set<number>()
  let fork = 0, approach = 0
  const finish = areas.length - 1
  const routes: { name: string; metres: number }[] = []
  while (fork !== finish) {
    blocked.add(fork)
    const cost = areas.map((_, i) => i === finish ? 0 : Infinity)
    for (let i = 1; i < areas.length; i++) {
      for (const [a, b, length] of links) {
        if (blocked.has(a) || blocked.has(b)) continue
        cost[a] = Math.min(cost[a], cost[b] + length)
        cost[b] = Math.min(cost[b], cost[a] + length)
      }
    }
    const options = links.flatMap(([a, b, length]) => {
      const next = a === fork ? b : b === fork ? a : -1
      return Number.isFinite(cost[next]) ? [{ next, length }] : []
    })
    if (!options.length) break
    if (options.length > 1 || options[0].next === finish) {
      for (const { next, length } of options) routes.push({ name: areas[next].name, metres: approach + length + cost[next] })
      break
    }
    approach += options[0].length
    fork = options[0].next
  }
  return { fork: areas[fork].name, routes, approachStops: blocked }
}

export function raceFork(areas: AreaOrigin[], paths: AreaOrigin[][]) {
  if (!paths.length) return
  const { fork, routes } = raceRoutes(areas, paths.map(([a, b]) => [areas.indexOf(a), areas.indexOf(b), 1]))
  if (routes.length !== 2 || routes.some(r => r.name === areas.at(-1)?.name)) return
  return [fork, routes[0].name, routes[1].name]
}

export function recoverySpots(plan: unknown, design: RecordedDesign) {
  const spots: [string, number, number, number][] = []
  const areas = design.origins
  if (!areas || !object(plan) || !object(plan.world) || plan.world.ground !== 'journey') return spots
  const paths = Array.isArray(plan.world.paths) ? plan.world.paths.filter(object) :
    areas.slice(1).map((b, i) => ({ from: areas[i].name, to: b.name }))
  const props: { x: number; z: number }[] = []
  const needAlternate = design.moments?.some(m => m.trap) && hasRace(design.moments)
  for (const model of Array.isArray(plan.models) ? plan.models.filter(object) : []) {
    for (const row of [model, ...(Array.isArray(model.also) ? model.also.filter(object) : [])]) {
      const mode = row.collisions ?? model.collisions
      if (mode === 'none' || mode === 'pointer' || (row.parent && row.parent !== '0')) continue
      try {
        const at = position(row, design)
        if (at) props.push(at)
      } catch {
        // Model validation reports malformed targets independently of terrain placement.
      }
    }
  }
  for (const area of areas.slice(1)) {
    if (!area.radius || area.radius < 5) continue
    const offset = Math.min(area.radius - 2, area.radius * 0.6)
    let first: { x: number; z: number } | undefined
    for (const path of paths) {
      const next = path.from === area.name ? path.to : path.to === area.name ? path.from : undefined
      const neighbor = areas.find(a => a.name === next)
      if (!neighbor) continue
      const dx = neighbor.x - area.x, dz = neighbor.z - area.z
      const distance = Math.hypot(dx, dz)
      if (!distance) continue
      const x = +(area.x + dx * offset / distance).toFixed(2)
      const z = +(area.z + dz * offset / distance).toFixed(2)
      if (props.some(p => Math.hypot(x - p.x, z - p.z) < 3)) continue
      if (first && Math.abs((x - area.x) * (first.z - area.z) - (z - area.z) * (first.x - area.x)) < 0.65 * offset ** 2) continue
      spots.push([area.name, x, area.height, z])
      if (!needAlternate || first) break
      first = { x, z }
    }
  }
  return spots
}

export function bridgeLandings(plan: unknown, notes: unknown[]) {
  if (!object(plan) || !object(plan.world) || plan.world.edge !== 'sky' || !Array.isArray(plan.areas)) return ''
  const areas = plan.areas
  const paths = Array.isArray(plan.world.paths) ? plan.world.paths :
    areas.slice(1).map((b, i) => ({ from: areas[i].name, to: b.name }))
  const targets = []
  for (const note of notes) {
    if (typeof note !== 'string' || !note.startsWith('BridgeLandings ')) continue
    let rows: unknown
    try { rows = JSON.parse(note.slice('BridgeLandings '.length)) } catch { continue }
    if (!Array.isArray(rows)) continue
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 4 || !row.every(Number.isFinite) || !Number.isInteger(row[0])) continue
      const path = paths[row[0]]
      if (!object(path) || typeof path.from !== 'string' || typeof path.to !== 'string') continue
      targets.push([path.from, path.to, ...row.slice(1)])
    }
  }
  if (!targets.length) return ''
  return '\nMeasured bridge landings [from,to,x,floorY,z] ' + JSON.stringify(targets) +
    '. These override estimated targets. Bridges curve over open air. For boosts and rescues use the exact XZ on the outgoing deck with Y + 0.5 or an unlocked island. Never extrapolate a straight offset. Confirm the player stays on solid ground after landing.'
}

function pursuit(areas: AreaOrigin[], routes: { metres: number }[]) {
  const start = areas[0], finish = areas[areas.length - 1]
  const x = finish.x - start.x, z = finish.z - start.z
  const distance = Math.hypot(x, z)
  if (distance < 1) return ''
  let halfWidth = 0
  for (const a of areas) {
    const dx = a.x - start.x, dz = a.z - start.z
    const progress = (dx * x + dz * z) / distance
    if (progress < 0 || progress > distance) return ''
    halfWidth = Math.max(halfWidth, Math.abs(dx * z - dz * x) / distance + (a.radius ?? 0))
  }
  const arrival = Math.ceil(Math.max(...routes.map(r => r.metres)) / 6.5)
  return ' For a chase from behind, the finish is ' + Math.round(distance) + ' m downrange. Cover at least ' +
    Math.ceil(2 * halfWidth) + ' m across the stops plus bends. Aim for the leading edge to reach the finish around ' +
    arrival + ' s after GO (longer route at 6.5 m/s with turns). Add mandatory action time. Include the head start in that estimate. Leave room for a close win and make a pause costly.'
}

export function plannedTerrain(request: Record<string, unknown>, design?: RecordedDesign, markers = false) {
  const key = (name: string) => name.trim().toLowerCase()
  const { terrain, ...model } = request
  if (!object(terrain) || !design?.footprint || !design.origins?.length ||
      design.origins.some(a => !Number.isFinite(a.radius)) ||
      new Set(design.origins.map(a => key(a.name))).size !== design.origins.length) {
    throw Error('Planned terrain needs a footprint and distinct named areas with radii.')
  }
  if ('size' in terrain || 'areas' in terrain || ['script', 'code', 'parent', 'position', 'rotation', 'scale', 'at', 'area'].some(k => k in model)) {
    throw Error('Planned terrain takes size and areas from plan_game and is placed at the origin. Use code for a custom transform.')
  }
  const areas = design.origins
  const paths = areas.slice(1).map((a, i) => ({ from: areas[i].name, to: a.name }))
  const wooded = typeof terrain.trees === 'number' && terrain.trees > 0 &&
    (terrain.understory || terrain.theme === 'meadow' || terrain.theme === 'autumn' || terrain.theme === 'snow' || terrain.theme === 'spooky')
  const options = { paths, winding: terrain.paths === undefined,
    ...(wooded ? { grove: areas[areas.length - 1].name } : {}), ...terrain, size: [design.footprint.width, design.footprint.depth], areas }
  const probes = []
  for (const target of design.groundTargets ?? []) {
    const area = target.area
    if (area !== undefined && !areas.some(a => key(a.name) === key(area))) continue
    const point = position(target, design)
    if (!point || point.x < 0 || point.z < 0 || point.x > options.size[0] || point.z > options.size[1]) continue
    probes.push([target.into, point.x, point.y, point.z])
  }
  const code = [
    'const ground=addons.terrain(JSON.parse(' + JSON.stringify(JSON.stringify(options)) + '))',
    'root.add(ground.group)',
    'addons.note(ground.areas,ground.sea)',
    terrain.pennants && 'if(ground.pennants) addons.note("RacePennants")',
    terrain.raceExits && 'for(const e of ground.exits??[]) addons.note("RaceExit",[ground.areas.findIndex(a=>a.name===e.area),...[e.x,e.y,e.z,e.radius].map(n=>+n.toFixed(2))])',
    terrain.jetRows && 'for(const e of ground.exits??[]) if(e.vents) addons.note("JetRow",[ground.areas.findIndex(a=>a.name===e.area),e.vents.map(p=>p.map(n=>+n.toFixed(2)))])',
    terrain.skyIslands && 'const decks=ground.trails.map(({points},i)=>[i,...points[Math.floor(points.length/2)].map(n=>+n.toFixed(2))])\n' +
      'for(let i=0;i<decks.length;i+=12) addons.note("BridgeLandings",decks.slice(i,i+12))',
    areas.length > 1 && hasRace(design.moments) &&
      'const centers=ground.areas.map(a=>[a.x,a.height,a.z]),index=name=>ground.areas.findIndex(a=>a.name===name)\n' +
      'addons.note("RaceDistances",ground.trails.map(({from,to,points})=>{const a=index(from),b=index(to),p=[centers[a],...points,centers[b]];return [a,b,+p.slice(1).reduce((sum,q,i)=>sum+Math.hypot(q[0]-p[i][0],q[1]-p[i][1],q[2]-p[i][2]),0).toFixed(2)]}))',
    markers && 'const sites=(ground.markerSites?.()??[]).slice(0,' + MAX_MODEL_COPIES + ')\n' +
      'for(let i=0;i<sites.length;i+=16) addons.note("MarkerSites",sites.slice(i,i+16).map(p=>p.map(n=>+n.toFixed(2))))',
    areas.length > 1 && 'for(const {from,to,width,points} of ground.trails??[]) addons.note("Trail",from,to,width,points.map(p=>p.map(n=>+n.toFixed(2))))',
    probes.length && 'for(const [name,x,y,z] of ' + JSON.stringify(probes) + '){\n' +
      '  const h=ground.heightAt(x,z)\n' +
      '  if(Math.abs(h-y)>0.15) addons.note("Check planned Y",name,y,"ground",+h.toFixed(2))\n}'
  ].filter(Boolean).join('\n')
  return { ...model, code, position: { x: 0, y: 0, z: 0 } }
}

function jetRows(planned: RecordedDesign, notes: unknown[]) {
  const pending = new Set(planned.moments?.flatMap(m =>
    m.trap === 'jet' && m.rowAt ? [m.rowAt.trim().toLowerCase()] : []))
  if (!pending.size) return ''
  const rows: NonNullable<RecordedDesign['jetRows']> = []
  for (const note of notes) {
    if (typeof note !== 'string' || !note.startsWith('JetRow ')) continue
    let row: unknown
    try { row = JSON.parse(note.slice(7)) } catch { continue }
    if (!Array.isArray(row) || !Number.isInteger(row[0])) continue
    const area = planned.origins?.[row[0]]
    const vents = row[1]
    if (!area || !Array.isArray(vents) || vents.length < 2 || !vents.every(v =>
      Array.isArray(v) && v.length === 3 && v.every(Number.isFinite))) continue
    if (pending.delete(area.name.trim().toLowerCase())) rows.push({ area: area.name, vents })
  }
  if (rows.length) planned.jetRows = rows
  return (rows.length ? '\nTerrain vent rows [world XYZ]. Use each with jetRow and keep the approach free. ' + JSON.stringify(rows) : '') +
    (pending.size ? '\nNo measured vent row at ' + JSON.stringify([...pending]) + '. Supply visible timed obstacles there separately and verify contact in Play.' : '')
}

function raceExits(areas: AreaOrigin[], notes: unknown[]) {
  const lines = []
  for (const note of notes) {
    if (typeof note !== 'string' || !note.startsWith('RaceExit ')) continue
    let row: unknown
    try { row = JSON.parse(note.slice('RaceExit '.length)) } catch { continue }
    if (!Array.isArray(row) || row.length !== 5 || !row.every(Number.isFinite)) continue
    const [i, x, y, z, radius] = row
    if (!Number.isInteger(i) || i <= 0 || i >= areas.length - 1 || radius <= 0) continue
    lines.push([areas[i].name, { x, y, z, radius }])
  }
  if (!lines.length) return ''
  return '\nExit stripes [area,Gate.exit] ' + JSON.stringify(lines) +
    '. For each of these checkpoint areas use a gate at the obstacle approach and its exact exit object. The runner must enter then cross the bright stripe after the obstacle before progress or rewards. Point the HUD toward the stripe. Keep its lane clear.'
}

export function racePace(design: RecordedDesign, notes: unknown[]) {
  const areas = design.origins
  if (!areas || areas.length < 2 || !hasRace(design.moments)) return ''
  const line = notes.find((n): n is string => typeof n === 'string' && n.startsWith('RaceDistances '))
  if (!line) return ''
  let links: unknown
  try { links = JSON.parse(line.slice('RaceDistances '.length)) } catch { return '' }
  if (!Array.isArray(links) || !links.every(e => Array.isArray(e) && e.length === 3 &&
    [e[0], e[1]].every(i => Number.isInteger(i) && i >= 0 && i < areas.length) &&
    e[0] !== e[1] && Number.isFinite(e[2]) && e[2] > 0)) return ''
  const { fork, routes, approachStops } = raceRoutes(areas, links)
  if (!routes.length) return ''
  const marked = routes.length === 2 && notes.includes('RacePennants') ?
    ' At ' + fork + ' the terrain marks ' + routes[0].name + ' with a gold sun and ' + routes[1].name +
    ' with a cyan moon. Use those symbols and the actual earned effect on the HUD. Confirm each effect on passed. Use the measured distances below over earlier estimates.' : ''
  routes.sort((a, b) => a.metres - b.metres)
  const similar = routes.some((r, i) => i > 0 && r.metres < routes[i - 1].metres * 1.1)
  const gates = areas.flatMap((a, i) => {
    const onRoute = approachStops.has(i) || i === areas.length - 1 || routes.some(r => r.name === a.name)
    return onRoute && a.radius && a.radius > 2 ? [[a.name, a.x, a.z, a.radius - 2]] : []
  })
  return '\nShortest trail estimates from ' + areas[0].name + ' to ' + areas[areas.length - 1].name + ' via ' +
    routes.map(r => r.name + ' ' + Math.round(r.metres) + ' m (~' + (r.metres / 10).toFixed(1) + ' s running)').join(', ') +
    '. Includes bends and slopes through centers. Add time for obstacles and decisions. Start pressure during the run.' +
    (gates.length ? ' Keep gate centers inside these landings [area,x,z,max horizontal offset in m] ' + JSON.stringify(gates) +
      '. Mark each turn on the ground. Offer return to last checkpoint after a fall without resetting time. For recoverable courses include a HUD action "Return" using game.request("recover") with no coordinates. Server checks active runner and cooldown before returning them to their own earned landing. Respect elimination rules.' : '') +
    (design.moments?.some(m => m.sweep) ? pursuit(areas, routes) : '') + marked +
    (similar ? ' Similar distances. Treat this as a tie. If promising a shortcut against the clock, put bonusMs on the risky route and a non-time benefit on the safer route. Advertise only the applied credit. Never promise a travel time saving from these estimates.' : '')
}

async function placeEffect(request: Record<string, unknown>, label: string, call: BrowserCall, signal?: AbortSignal) {
  try {
    const result: unknown = JSON.parse(await call('scene_request', { request, label }, signal))
    if (request.type === 'buildModel') {
      return object(result) && typeof result.model === 'string' && typeof result.id === 'string' ? result.id : null
    }
    if (object(result) && typeof result.rootId === 'string' &&
      (result.problems === undefined || (Array.isArray(result.problems) && !result.problems.length))) return result.rootId
  } catch (error) {
    if (signal?.aborted || error instanceof ToolRefused) throw error
  }
  return null
}

export function floodSurface(plan: unknown, design: RecordedDesign) {
  if (!object(plan) || !object(plan.world) || plan.world.ground !== 'journey' || plan.world.flooded !== true ||
      !design.footprint || !design.origins?.length) return
  const lowest = Math.min(...design.origins.map(area => area.height))
  if (lowest < 1.5) throw Error('For shallow flooded ground raise every clearing to at least 1.5 m. Keep the trails dry.')
  if (plan.world.edge === 'drop') throw Error('Use rim or open edges to hold shallow water between trails.')
  const { width, depth } = design.footprint
  return {
    type: 'placePrefab', slug: 'builtin:sea', name: 'Floodwater',
    position: { x: width / 2, y: lowest - 0.5, z: depth / 2 },
    params: { width, length: depth, depth: 0.8, color: '#298f99', layers: 4, flow: 0.65, swim: false }
  }
}

export async function placeFlood(plan: unknown, design: RecordedDesign, call: BrowserCall, signal?: AbortSignal) {
  if (!design.groundBuilt) return ''
  const request = floodSurface(plan, design)
  if (!request || !object(plan)) return ''
  const water = 'Shallow water at y=' + request.position.y + ' m between dry paths. Keep spawn and interaction points on land.'
  design.place += '\n' + water
  design.text += '\n' + water
  if (Array.isArray(plan.models) && plan.models.some(m => object(m) && object(m.placePrefab) &&
    (m.placePrefab.slug === 'builtin:sea' || m.placePrefab.slug === 'sea')))
    return '\nUsing the planned Sea. Check it covers the floodplain at y=' + request.position.y + ' m.'
  const id = await placeEffect(request, 'Filling the shallows', call, signal)
  if (id) return '\nPlaced Floodwater (entity ' + id + '). Check for moving water beside the trail in Play. Keep a single Sea.'
  return '\nWater unconfirmed. Inspect Floodwater and repair only the Sea if needed: ' + JSON.stringify(request)
}

export const lightingModes = ['day', 'morning', 'golden', 'dusk', 'night', 'snow', 'desert', 'spooky', 'alien', 'phase', 'preserve']

export async function placeLighting(plan: unknown, design: RecordedDesign, call: BrowserCall, signal?: AbortSignal) {
  if (!design.groundBuilt || !object(plan) || !object(plan.world) || plan.world.ground === 'preserve') return ''
  const mood = plan.world.lighting
  if (typeof mood !== 'string' || !lightingModes.includes(mood) || mood === 'preserve') return ''
  if (Array.isArray(plan.models) && plan.models.some(m => object(m) && object(m.placePrefab) &&
      (m.placePrefab.slug === 'builtin:sky' || m.placePrefab.slug === 'sky'))) return '\nUse the planned Sky as the sole light controller.'
  if (mood === 'phase') {
    const cue = '\nChanging light. Bind sky to the gameplay phase in client startup with bindSky from ./runtime/sky. Include the starting phase. Omit a fixed Sky.'
    design.text += cue
    return cue
  }
  const request = {
    type: 'placePrefab', slug: 'builtin:sky', name: 'Scene lighting', position: { x: 0, y: 0, z: 0 },
    params: { mood, ...(mood === 'night' && { ambient: '#bbcaff', brightness: 1.2 }) }
  }
  const id = await placeEffect(request, 'Setting the scene lighting', call, signal)
  if (!id) return '\nLighting unconfirmed. Inspect for an existing Sky before retrying ' + JSON.stringify(request)
  const cue = '\nFixed Sky lighting: ' + mood + '. Keep a single lighting owner. Keep the first action and route readable against the background.'
  design.text += cue
  design.place += cue
  return cue + ' Sky entity ' + id + '. Check after the sky settles in Play.'
}

export async function placeWeather(plan: unknown, design: RecordedDesign, call: BrowserCall, signal?: AbortSignal) {
  if (!design.groundBuilt || !object(plan)) return ''
  const weather = design.moments?.filter(m => m.kind === 'weather' && m.particles) ?? []
  const effect = weather[0]?.particles
  if (!effect || weather.some(m => m.particles !== effect)) return ''
  if (Array.isArray(plan.models) && plan.models.some(m => object(m) && object(m.placePrefab) &&
    m.placePrefab.slug === 'builtin:ambient-particles' && object(m.placePrefab.params) && m.placePrefab.params.effect === effect)) return ''
  const storm = weather.some(m => m.storm)
  const request = {
    type: 'placePrefab', slug: 'builtin:ambient-particles', name: 'Traveling ' + effect,
    position: { x: 0, y: 8, z: 0 },
    params: { effect, followPlayer: true, spread: 20, ...(storm ? { storm } : {}), density: storm ? (effect === 'snow' ? 3 : 2) : 1,
      drift: storm ? (effect === 'snow' ? 0.35 : 3) : 0.055 }
  }
  design.text += '\nThe editor handles visible ' + effect + ' with Ambient Particles. Do not draw precipitation in scripts. Implement the gameplay and feedback it drives.'
  const id = await placeEffect(request, 'Adding traveling ' + effect, call, signal)
  if (id) return '\nPlaced ' + request.name + ' (entity ' + id + ') with Ambient Particles. Keep one weather prefab. Check visibility in Play.' +
    (storm ? ' Mist moves with the wind. Respect the planned lighting and existing controls.' : '')
  return '\nCould not confirm ' + request.name + '. Inspect the emitter and repair just the weather if needed. Keep the terrain.'
}

export function trailMarkers(plan: unknown, models: unknown[], notes: unknown[]) {
  if (!object(plan) || !object(plan.world) || !hasTrails(plan.world) || typeof plan.world.trailMarker !== 'string') return
  const name = plan.world.trailMarker
  const marker = models.find(m => object(m) && m.into === name)
  if (!object(marker) || marker.setSize || marker.placePrefab || marker.parent || (marker.collisions && marker.collisions !== 'none')) return
  const { rows, slugs } = occupiedTargets(models.filter(object))
  const also = Array.isArray(marker.also) ? marker.also : []
  const room = Math.min(MAX_MODEL_COPIES - also.length, 200 - rows.length)
  let index = 0
  const copies: CopyTarget[] = []
  for (const line of notes) {
    if (typeof line !== 'string' || !line.startsWith('MarkerSites ')) continue
    let sites: unknown
    try { sites = JSON.parse(line.slice('MarkerSites '.length)) } catch { continue }
    if (!Array.isArray(sites)) continue
    for (const at of sites) {
      if (copies.length >= room) break
      if (!Array.isArray(at) || at.length !== 3 || !at.every(Number.isFinite)) continue
      let into: string
      do { into = 'Trail beacon ' + ++index } while (slugs.has(modelSlug(into)))
      copies.push({ into, at, collisions: 'none' })
    }
  }
  if (!copies.length) return
  return { count: copies.length, models: models.map(m => m === marker ? { ...marker, also: [...also, ...copies] } : m) }
}

export async function placeLandscape(plan: unknown, planned: RecordedDesign, ground: Record<string, unknown>,
  extra: unknown[], call: BrowserCall, signal?: AbortSignal) {
  let models = object(plan) ? plan.models : undefined
  let groundNotes = ''
  const { skyLayer, ...request } = ground
  const result: unknown = JSON.parse(await call('scene_request', { request, label: 'Building the playable landscape' }, signal))
  if (!object(result) || typeof result.model !== 'string')
    throw Error('Terrain was not confirmed. Inspect the site and choose preserve for existing ground.')
  planned.groundBuilt = true
  const spots = recoverySpots(plan, planned)
  if (spots.length) {
    const reserve = '\nReserve a 1.5 m clear radius and headroom at checkpoint returns [area,world X,floor Y,world Z] ' + JSON.stringify(spots) + '.'
    const alternate = new Set(spots.map(s => s[0])).size < spots.length
      ? ' For repeated areas the second spot is a backup on a different approach.' : ''
    const recovery = reserve + alternate + ' Use these XZ with Y + 0.5 for recovery at unlocked stops. Keep gate centers separate. Never teleport into a landmark. These avoid planned origins only. Verify a walk out after recovery.'
    planned.place += reserve
    planned.text += recovery
    groundNotes += recovery
  }
  if (Array.isArray(models) && extra.length) models = [...models, ...extra]
  const rows = jetRows(planned, Array.isArray(result.notes) ? result.notes : [])
  planned.text += rows
  groundNotes += rows
  if (Array.isArray(result.notes)) {
    const marked = Array.isArray(models) && trailMarkers(plan, models, result.notes)
    if (marked) {
      models = marked.models
      groundNotes += '\nOrdered ' + marked.count + ' decorative trail marker copies with the existing model.'
    }
    const pacing = racePace(planned, result.notes) + bridgeLandings(plan, result.notes)
    const exits = planned.origins && hasRace(planned.moments) ? raceExits(planned.origins, result.notes) : ''
    if (result.notes.includes('RacePennants')) planned.markedFork = true
    if (exits) planned.markedExits = true
    planned.text += pacing + exits
    groundNotes += pacing + exits + '\nGround heights and trails: ' + JSON.stringify(result.notes.filter(n => typeof n !== 'string' || !/^(MarkerSites |RaceDistances |RaceExit |JetRow |BridgeLandings |RacePennants$)/.test(n)))
  }
  if (object(skyLayer)) {
    const { slugs } = occupiedTargets(Array.isArray(models) ? models.filter(object) : [])
    let name = 'Sky scenery'
    for (let i = 2; slugs.has(modelSlug(name)); i++) name = 'Sky scenery ' + i
    const id = await placeEffect({
      type: 'buildModel', name, collisions: 'none', position: { x: 0, y: 0, z: 0 },
      code: 'root.add(addons.skyScenery(JSON.parse(' + JSON.stringify(JSON.stringify(skyLayer)) + ')))'
    }, 'Framing the islands and bridges', call, signal)
    if (id) {
      const note = '\n' + name + ' adds noncolliding clouds, low bridge lamps and scattered plants or rocks along island rims. Keep structures at least 2 m back from the rim. Recover falls in script.'
      planned.place += note
      planned.text += note
      groundNotes += note + ' Entity ' + id + '.'
    } else groundNotes += '\nCould not confirm ' + name + '. Inspect before adding clouds or bridge lights. Keep the playable terrain.'
  }
  groundNotes += await placeFlood(plan, planned, call, signal)
  groundNotes += await placeLighting(plan, planned, call, signal)
  groundNotes += await placeWeather(plan, planned, call, signal)
  return { models, notes: groundNotes }
}
