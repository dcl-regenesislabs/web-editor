import { describe, expect, it } from 'vitest'
import type { PrefabSnapshot } from '../../prefabs/format'
import { FALL_CHECK_IDS } from './scene-check-falls'
import { check, context, entityScripts, scriptRow, transform } from './scene-check-fixtures'
import { runSceneChecks, type SceneFinding } from './scene-checks'

const NAME = 'core-schema::Name'
const COLLIDER = { mesh: { $case: 'box', box: {} } }
const TRIGGER = { areas: [] }
const QUARTER = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 }
const ORIGIN = { '5': { Transform: transform() } }
const ONE_PARCEL = [{ x: 0, y: 0 }]
// x -16..32, z 0..16, and that twice over in z
const ROW = [{ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }]
const BLOCK = [...ROW, { x: -1, y: 1 }, { x: 0, y: 1 }, { x: 1, y: 1 }]
const SHOVE = 'src/scripts/Shove.ts'
const SAW = 'src/scripts/Saw.ts'
const scripts = {
  [SHOVE]: 'export class Shove {\n  constructor(public src: string, public entity: Entity, public knockback: number = 14) {}\n' +
    '  start() { onEnter(() => applyImpulseToPlayer({ direction: Vector3.Forward() })) }\n}',
  [SAW]: "export class Saw {\n  constructor(public src: string, public entity: Entity) {}\n  start() { onEnter((player) => damage(player, 10)) }\n}",
  'src/scripts/Spin.ts': 'export class Spin {\n  update(dt: number) { Transform.getMutable(this.entity).rotation = turn(dt) }\n}'
}

type Vec = { x: number; y: number; z: number }
const at = (x: number, y: number, z: number): Vec => ({ x, y, z })
const aboutX = (degrees: number) => ({ x: Math.sin((degrees * Math.PI) / 360), y: 0, z: 0, w: Math.cos((degrees * Math.PI) / 360) })

function box(name: string, position: Vec, scale: Vec, extra: PrefabSnapshot[string] = {}, parent = 0): PrefabSnapshot[string] {
  return { [NAME]: { value: name }, Transform: { ...transform(position, parent), scale }, ...extra }
}
const floor = (name: string, position: Vec, scale: Vec, parent = 0) => box(name, position, scale, { MeshCollider: COLLIDER }, parent)
const hazard = (name: string, position: Vec, scale: Vec, script: string, knockback?: number, parent = 0) => box(name, position, scale, {
  TriggerArea: TRIGGER,
  ...entityScripts([scriptRow(script, knockback === undefined ? {} : { knockback: { type: 'number', value: knockback } })])
}, parent)

describe('a raised floor with an open edge', () => {
  const run = check(FALL_CHECK_IDS.openEdge)

  it('warns of an edge as near the scene\'s edge as a player jogging off it comes down, by how high it is', () => {
    // x 5..11, z 4..7: the south edge is 4 m from the scene's edge, the north 9 m, the others 21 m
    const roof = (top: number): PrefabSnapshot => ({ ...ORIGIN, '512': floor('Roof A', at(8, top - 0.5, 5.5), at(6, 1, 3)) })
    // jogging off at 8 m/s, a player comes down 7.2 m out from 4 m up, and 11.3 m out from 10 m up
    const low = run(context({ snapshot: roof(4), parcels: ROW }))
    expect(low).toHaveLength(1)
    expect(low[0]).toMatchObject({ id: FALL_CHECK_IDS.openEdge, level: 'warning', title: '"Roof A" has an open south edge 4.0 m up', entityId: '512' })
    expect(low[0].detail).toContain('6.0 m of its south edge has no wall, rail or floor beyond it: it faces the scene\'s edge 4.0 m away, ' +
      'and a player jogging off it comes down up to 7.2 m out, outside the scene, where nothing respawns them')
    expect(low[0].detail).toContain('put a wall or rail at least 0.8 m high along that edge, or build a wall at least 0.8 m higher than ' +
      'the floor just inside the scene\'s edge beyond it, or move the floor further from the scene\'s edge')
    expect(run(context({ snapshot: roof(10), parcels: ROW })).map((f) => f.title))
      .toEqual(['"Roof A" has an open south edge 10.0 m up', '"Roof A" has an open north edge 10.0 m up'])
  })

  it('takes a top a few degrees off flat as a raised floor, and a turned sheet with no thickness', () => {
    const titles = (part: PrefabSnapshot[string]): string[] => run(context({ snapshot: { ...ORIGIN, '512': part }, parcels: ROW })).map((f) => f.title)
    // Roof A 4 m up as above, laid a degree off level
    const roof = floor('Roof A', at(8, 3.5, 5.5), at(6, 1, 3))
    expect(titles({ ...roof, Transform: { position: at(8, 3.5, 5.5), rotation: aboutX(1), scale: at(6, 1, 3), parent: 0 } }))
      .toEqual(['"Roof A" has an open south edge 4.0 m up'])
    // a 6 x 3 sheet 4 m up, turned 30° about the vertical: its south edge 2.7 m from the scene's
    const sheet = floor('Sheet', at(8, 4, 5.5), at(6, 0, 3))
    const thirty = { x: 0, y: Math.sin(Math.PI / 12), z: 0, w: Math.cos(Math.PI / 12) }
    expect(titles({ ...sheet, Transform: { position: at(8, 4, 5.5), rotation: thirty, scale: at(6, 0, 3), parent: 0 } }))
      .toEqual(['"Sheet" has an open south edge 4.0 m up'])
  })

  it('ends a jog off an edge at a wall it runs into or a floor it checks itself, and at nothing it only seems to meet', () => {
    // x 5..11, z 4..7, 10 m up: a jog off its south edge is 9.3 m up 3 m out and 8.75 m up at the scene's edge, 4 m out
    const found = (extra: PrefabSnapshot[string]): SceneFinding[] => run(context({
      snapshot: { ...ORIGIN, '512': floor('Roof C', at(8, 9.5, 5.5), at(6, 1, 3)), '513': extra }, parcels: BLOCK
    }))
    const roof = (extra: PrefabSnapshot[string]): string[] => found(extra).filter((f) => f.entityId === '512').map((f) => f.title)
    const open = ['"Roof C" has an open south edge 10.0 m up']
    expect(roof({})).toEqual(open)
    expect(roof(floor('Wall', at(8, 5.5, 0.25), at(8, 11, 0.5)))).toEqual([])
    // the same wall, made of a box turned a quarter about x
    expect(roof({ ...floor('Wall', at(8, 5.5, 0.25), at(8, 0.5, 11)), Transform: { position: at(8, 5.5, 0.25), rotation: aboutX(90), scale: at(8, 0.5, 11), parent: 0 } })).toEqual([])
    // a terrace 1 m lower out to the scene's edge ends it there, and is warned of itself
    expect(found(floor('Terrace', at(8, 8.5, 1.75), at(8, 1, 3.5))).map((f) => f.title)).toEqual(['"Terrace" has an open south edge 9.0 m up'])
    const slider = entityScripts([scriptRow('custom/run_progress/scripts/moving-platform.ts', { distance: { type: 'number', value: 12 } })])
    // tipped 70 degrees about x: its bounds stand 9.6 m tall and 3.9 m deep in front of the edge
    const tipped = { x: Math.sin((35 * Math.PI) / 180), y: 0, z: 0, w: Math.cos((35 * Math.PI) / 180) }
    const passes: Array<[string, PrefabSnapshot[string]]> = [
      ['a wall the jog steps onto', floor('Wall', at(8, 4.75, 0.5), at(8, 9.5, 1))],
      ['a ledge too narrow to be a floor', floor('Ledge', at(8, 8.5, 0.7), at(8, 1, 1.4))],
      ['a wall beside the way', floor('Wall', at(13, 5.5, 0.25), at(2, 11, 0.5))],
      ['a wall outside the scene', floor('Wall', at(8, 5.5, -0.75), at(8, 11, 0.5))],
      ['a platform that slides away', box('Gondola', at(8, 8.5, 1.75), at(8, 1, 3.5), { MeshCollider: COLLIDER, ...slider })],
      ['a ramp whose bounds are not its shape', { ...floor('Ramp', at(8, 4.8, 2), at(8, 0.5, 10)), Transform: { position: at(8, 4.8, 2), rotation: tipped, scale: at(8, 0.5, 10), parent: 0 } }]
    ]
    for (const [what, extra] of passes) expect(roof(extra), what).toEqual(open)
  })

  it('takes a floor as going on past an edge where a player stands on it, square, turned or tipped, but not a plank\'s end or a slope too steep to walk', () => {
    const titles = (snapshot: PrefabSnapshot, id?: string): string[] => run(context({ snapshot: { ...ORIGIN, ...snapshot }, parcels: BLOCK }))
      .filter((f) => id === undefined || f.entityId === id).map((f) => f.title)
    const turned = (part: PrefabSnapshot[string], position: Vec, degrees: number, scale: Vec): PrefabSnapshot[string] =>
      ({ ...part, Transform: { position, rotation: aboutX(degrees), scale, parent: 0 } })
    // Roof C as above, its south edge at z 4; beyond it at its height, z 0.5..4, a floor made of a box turned a quarter
    // about x
    const roofC = floor('Roof C', at(8, 9.5, 5.5), at(6, 1, 3))
    expect(titles({ '512': roofC, '513': turned(floor('Roof D', at(8, 9.5, 2.25), at(6, 3.5, 1)), at(8, 9.5, 2.25), 90, at(6, 3.5, 1)) }, '512')).toEqual([])
    // a plank 0.2 m thick tipped 75° toward the edge: its end, 9.85 m up just past it, is all of it a player stands on
    const plank = turned(floor('Plank', at(8, 8.3, 3.3), at(6, 0.2, 3.2)), at(8, 8.3, 3.3), -75, at(6, 0.2, 3.2))
    expect(titles({ '512': roofC, '513': plank }, '512')).toEqual(['"Roof C" has an open south edge 10.0 m up'])
    // a slope 3 m long rising at 50° to the edge, steeper than a player walks
    const steep = (50 * Math.PI) / 180
    const mid = at(8, 10 - 1.5 * Math.sin(steep) - 0.1 * Math.cos(steep), 4 - 1.5 * Math.cos(steep) + 0.1 * Math.sin(steep))
    expect(titles({ '512': roofC, '513': turned(floor('Slope', mid, at(6, 0.2, 3)), mid, -50, at(6, 0.2, 3)) }, '512'))
      .toEqual(['"Roof C" has an open south edge 10.0 m up'])
    // a roof 3 m up at x 5..11, z 6..12, 6 m from the scene's edge; a ramp 0.2 m thick rises from z 0.5 to its south edge
    const roofE = floor('Roof E', at(8, 2.5, 9), at(6, 1, 6))
    expect(titles({ '512': roofE })).toEqual(['"Roof E" has an open south edge 3.0 m up'])
    const slope = Math.atan2(3, 5.5)
    const centre = at(8, 1.5 - 0.1 * Math.cos(slope), 3.25 + 0.1 * Math.sin(slope))
    const ramp = turned(floor('Ramp', centre, at(6, 0.2, Math.hypot(5.5, 3))), centre, (-slope * 180) / Math.PI, at(6, 0.2, Math.hypot(5.5, 3)))
    expect(titles({ '512': roofE, '513': ramp })).toEqual([])
    // the same ramp laid as six boards end to end: the top one reaches 0.9 m out, and the floor goes on over the next
    const board = at(6, 0.2, Math.hypot(5.5, 3) / 6)
    const boards = Object.fromEntries(Array.from({ length: 6 }, (_, k) => {
      const along = (k + 0.5) / 6
      const middle = at(8, 3 * along - 0.1 * Math.cos(slope), 0.5 + 5.5 * along + 0.1 * Math.sin(slope))
      return [String(520 + k), turned(floor(`Board ${k + 1}`, middle, board), middle, (-slope * 180) / Math.PI, board)]
    }))
    expect(titles({ '512': roofE, ...boards })).toEqual([])
  })

  it('takes what stays put or rides with a moving floor as closing its edge, and nothing else that moves past it', () => {
    const titles = (snapshot: PrefabSnapshot, id?: string): string[] => run(context({ snapshot: { ...ORIGIN, ...snapshot }, parcels: BLOCK }))
      .filter((f) => id === undefined || f.entityId === id).map((f) => f.title)
    const slider = entityScripts([scriptRow('custom/run_progress/scripts/moving-platform.ts', { distance: { type: 'number', value: 12 } })])
    // Roof C, and a gondola docked flush with its south edge
    const roofC = floor('Roof C', at(8, 9.5, 5.5), at(6, 1, 3))
    const gondola = box('Gondola', at(8, 9.5, 2.25), at(6, 1, 3.5), { MeshCollider: COLLIDER, ...slider })
    expect(titles({ '512': roofC, '513': gondola }, '512')).toEqual(['"Roof C" has an open south edge 10.0 m up'])
    // a gondola's deck where Roof C was, and a rail along its south side, both moved by the group's script
    const group = box('Gondola', at(0, 0, 0), at(1, 1, 1), slider)
    const deck = floor('Deck', at(8, 9.5, 5.5), at(6, 1, 3), 600)
    expect(titles({ '600': group, '512': deck })).toEqual(['"Deck" has an open south edge 10.0 m up'])
    expect(titles({ '600': group, '512': deck, '513': floor('Rail', at(8, 10.5, 3.9), at(6, 1, 0.1), 600) })).toEqual([])
    // a rail that stays put along all the deck slides past, x -7..23
    expect(titles({ '600': group, '512': deck, '513': floor('Rail', at(8, 10.5, 3.9), at(30, 1, 0.1)) })).toEqual([])
  })

  it('leaves a railed edge alone, and a floor in a scene it cannot place', () => {
    const roof = floor('Roof A', at(8, 3.5, 2.5), at(6, 1, 3))
    // z 0.8..0.9, rising to 5 m: 1 m above the floor, 0.1 m outside its south edge
    const rail = floor('Rail', at(8, 4.5, 0.85), at(6, 1, 0.1))
    expect(run(context({ snapshot: { ...ORIGIN, '512': roof, '513': rail }, parcels: ROW }))).toEqual([])
    expect(run(context({ snapshot: { '512': roof }, parcels: ROW }))).toEqual([])
  })

  it('warns of an edge a shove can throw a player over, by how far its knockback throws', () => {
    // a 6 x 4 roof 2.5 m up at x 5..11, z 6..10, 6 m from the scene's south and north edges: a jog off it comes down
    // 5.7 m out, inside the scene. The shove's area, x 7.5..8.5 and z 8..9, ends 1 m short of its north edge
    const scene = (knockback?: number): PrefabSnapshot => ({
      ...ORIGIN,
      '512': floor('Roof B', at(8, 2, 8), at(6, 1, 4)),
      '513': hazard('Pusher', at(8, 3, 8.5), at(1, 1, 1), SHOVE, knockback)
    })
    const set = run(context({ snapshot: scene(6), parcels: ROW, scripts }))
    expect(set.map((f) => f.title)).toEqual(['"Roof B" has an open north edge 2.5 m up'])
    // a sheet with no thickness beyond that edge, at the roof's height, z 10..13, goes on from it
    const sheet = { ...scene(6), '514': floor('Sheet', at(8, 2.5, 11.5), at(6, 0, 3)) }
    expect(run(context({ snapshot: sheet, parcels: ROW, scripts })).filter((f) => f.entityId === '512')).toEqual([])
    expect(set[0].detail).toContain('"Pusher" can throw a player over it (its reach comes 1.0 m from the edge, and knockback 6 throws about 1.9 m)')
    // the script's own default of 14 throws 7.3 m: past every edge, and out of the scene only over the north one, 1 + 6 m away
    const declared = run(context({ snapshot: scene(), parcels: ROW, scripts }))
    expect(declared.map((f) => f.title.split(' has an open ')[1])).toEqual(['west edge 2.5 m up', 'east edge 2.5 m up', 'south edge 2.5 m up', 'north edge 2.5 m up'])
    expect(declared.map((f) => f.detail.includes('and out of the scene'))).toEqual([false, false, false, true])
  })

  it('measures a floor through its own quarter turn under a stretched group', () => {
    // the ledge's x (2) turns to the group's z and its z (0.5) to the group's x, stretched by 4: a 2 x 2 floor at
    // x 7..9, z 0.5..2.5, its south edge 0.5 m from the parcel's edge
    const snapshot = {
      ...ORIGIN,
      '600': box('Ledge Group', at(8, 0, 1.5), at(4, 1, 1)),
      '512': { ...floor('Ledge', at(0, 3.5, 0), at(2, 1, 0.5), 600), Transform: { position: at(0, 3.5, 0), rotation: QUARTER, scale: at(2, 1, 0.5), parent: 600 } }
    }
    const found = run(context({ snapshot, parcels: ROW }))
    expect(found.map((f) => f.title)).toEqual(['"Ledge" has an open south edge 4.0 m up'])
    expect(found[0].detail).toContain('2.0 m of its south edge has no wall, rail or floor beyond it: it faces the scene\'s edge 0.5 m away')
  })

  it('reads a floor stretched far past the parcels only where it meets the scene, and promptly', () => {
    // 1,000 km square, its east edge at x 5 running through the parcel: its other edges are 500 km and more away
    const snapshot = { ...ORIGIN, '512': floor('Sky Deck', at(5 - 5e5, 3.5, 8), at(1e6, 1, 1e6)) }
    const start = performance.now()
    const found = runSceneChecks(context({ snapshot, parcels: ONE_PARCEL })).filter((f) => f.id === FALL_CHECK_IDS.openEdge)
    expect(performance.now() - start).toBeLessThan(500)
    expect(found.map((f) => f.title)).toEqual(['"Sky Deck" has an open east edge 4.0 m up'])
    expect(found[0].detail).toContain('it faces the scene\'s edge 0.0 m away')
  })

  it('still finds a shove at a stretched floor\'s corner and measures the whole edge, promptly, while the scene\'s parcels are unknown', () => {
    // 3 million km square: a side has more half-metre points than an array can hold
    const snapshot = {
      ...ORIGIN,
      '512': floor('Sky Deck', at(5 - 1.5e9, 3.5, 8), at(3e9, 1, 3e9)),
      // 0.5 m inside its east and south edges, where they meet at x 5, z 8 - 1.5e9
      '513': hazard('Pusher', at(4, 4.5, 9 - 1.5e9), at(1, 1, 1), SHOVE)
    }
    const start = performance.now()
    const found = runSceneChecks(context({ snapshot, scripts })).filter((f) => f.id === FALL_CHECK_IDS.openEdge)
    expect(performance.now() - start).toBeLessThan(500)
    expect(found.map((f) => f.title)).toEqual(['"Sky Deck" has an open east edge 4.0 m up', '"Sky Deck" has an open south edge 4.0 m up'])
    expect(found[0].detail).toContain('3000000000.0 m of its east edge has no wall, rail or floor beyond it: "Pusher" can throw a player over it')
  })
})

describe('a hazard that reaches a token, the finish, a spawn or the way off a roof', () => {
  const run = check(FALL_CHECK_IDS.hazardReach)
  const RUN_PROGRESS = 'custom/run_progress/scripts/run-progress.tsx'
  const course = entityScripts([scriptRow(RUN_PROGRESS, {
    collectibleAreas: { type: 'string', value: 'Token 1, Token 2' },
    finishArea: { type: 'string', value: 'Goal' }
  })])

  it('names each target the hazard\'s area covers, at the height players stand there', () => {
    const snapshot = {
      ...ORIGIN,
      '512': { [NAME]: { value: 'Course' }, ...course },
      // x 4..12, z 4..12, top 5; the next roof starts 3 m east of it
      '513': floor('Roof', at(8, 4.5, 8), at(8, 1, 8)),
      '514': floor('Roof East', at(18, 4.5, 8), at(6, 1, 8)),
      // x 5..7, z 5..7 on the roof
      '515': hazard('Saw', at(6, 5.5, 6), at(2, 1, 2), SAW),
      // on the 1 m strip inside the roof's east edge
      '516': hazard('Pusher', at(11.5, 5.5, 8), at(1, 1, 1), SHOVE),
      '517': box('Token 1', at(6.5, 5.5, 6.5), at(1, 1, 1), { TriggerArea: TRIGGER }),
      '518': box('Token 2', at(10, 5.5, 10), at(1, 1, 1), { TriggerArea: TRIGGER }),
      // over the saw, 3 m above where it hurts
      '519': box('Goal', at(6, 9.5, 6), at(1, 1, 1), { TriggerArea: TRIGGER }),
      // the course's default start marker, a 0.8 m square from x 6.8
      '520': box('Start Spawn', at(7.2, 5, 5.5), at(1, 1, 1))
    }
    const found = run(context({ snapshot, parcels: [{ x: 0, y: 0 }, { x: 1, y: 0 }], scripts, spawnPoints: [at(5.5, 5, 6), at(10, 5, 5)] }))
    expect(found.map((f) => f.title)).toEqual([
      '"Saw" reaches the collectible "Token 1"',
      '"Saw" reaches the spawn marker "Start Spawn"',
      '"Saw" reaches the scene\'s spawn point 1',
      '"Pusher" reaches the east edge of "Roof" toward "Roof East"'
    ])
    expect(found[0]).toMatchObject({ level: 'warning', entityId: '515' })
    expect(found[0].detail).toBe('"Saw" hurts players, and its reach covers the collectible "Token 1": players take the hit to collect it. ' +
      'Move the hazard or the collectible "Token 1" so they no longer meet, unless taking that risk is the challenge.')
  })

  it('sweeps a spinning hazard\'s area around its pivot', () => {
    // the arm's area spans x 9.5..10.5 from a pivot at 8,8: it sweeps a disc of radius 2.51 m, over the token 1.7 m north
    const snapshot = {
      ...ORIGIN,
      '512': { [NAME]: { value: 'Course' }, ...course },
      '513': box('Sweeper', at(8, 5, 8), at(1, 1, 1), entityScripts([scriptRow('src/scripts/Spin.ts')])),
      '514': hazard('Sweeper Arm', at(2, 0.5, 0), at(1, 1, 0.5), SHOVE, 6, 513),
      '515': box('Token 1', at(8, 5.5, 10.2), at(1, 1, 1), { TriggerArea: TRIGGER })
    }
    const found = run(context({ snapshot, parcels: ONE_PARCEL, scripts }))
    expect(found.map((f) => f.title)).toEqual(['"Sweeper Arm" reaches the collectible "Token 1"'])
    expect(found[0].detail).toContain('"Sweeper Arm" shoves players, swept by "Sweeper", and its reach covers')
  })

  it('slides a hazard along its track as the track is turned and stretched', () => {
    // the pusher slides 3 m along the track's x, which the track turns to z and stretches by 2: 6 m either way of
    // z 7..9, so it reaches the token at z 14..15 and not the one east of it
    const snapshot = {
      ...ORIGIN,
      '512': { [NAME]: { value: 'Course' }, ...course },
      '600': { [NAME]: { value: 'Track' }, Transform: { position: at(8, 5, 8), rotation: QUARTER, scale: at(2, 1, 1), parent: 0 } },
      '513': box('Pusher', at(0, 0, 0), at(1, 1, 1), entityScripts([scriptRow('custom/run_progress/scripts/moving-platform.ts', {
        axis: { type: 'string', value: 'x' }, distance: { type: 'number', value: 3 }
      })]), 600),
      '514': hazard('Pusher Pad', at(0, 0.5, 0), at(1, 1, 1), SAW, undefined, 513),
      '515': box('Token 1', at(8, 5.5, 14.5), at(1, 1, 1), { TriggerArea: TRIGGER }),
      '516': box('Token 2', at(11, 5.5, 8), at(1, 1, 1), { TriggerArea: TRIGGER })
    }
    expect(run(context({ snapshot, parcels: ONE_PARCEL, scripts })).map((f) => f.title)).toEqual(['"Pusher Pad" reaches the collectible "Token 1"'])
  })
})
