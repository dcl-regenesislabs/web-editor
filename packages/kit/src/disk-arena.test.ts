import { expect, it } from 'vitest'
import { createDiskArena } from '../runtime-modules/pure/arena'
import { createFixedClock } from '../runtime-modules/pure/fixedClock'

const disk = (x: number, vx: number, mass = 1) => ({
  body: { position: { x, z: 0 }, velocity: { x: vx, z: 0 } }, radius: .05, mass
})

it('keeps the moving wall on the server phase when a client restores a snapshot', () => {
  const make = () => createDiskArena([disk(0, 0)], t => [{
    a: { x: 2.2 - t, z: -1 }, b: { x: 2.2 - t, z: 1 }, velocity: { x: -1, z: 0 }
  }])
  const server = make(), late = make()
  server.step(2)
  late.reset(2)
  const hits = late.step(.2)
  expect(hits[0]?.time).toBeCloseTo(2.15)
  expect(hits).toEqual(server.step(.2))
  late.reset()
  expect(late.step(.2)).toEqual([])
})

it('finds a glancing contact even when the two disks cross in one tick', () => {
  const a = disk(0, 90, 2), b = disk(.4, -10)
  b.body.position.z = .06
  const arena = createDiskArena([a,b], [], 1)
  const hits = arena.step(1/120)
  expect(hits).toHaveLength(1)
  expect(hits[0]).toMatchObject({ a: 0, b: 1 })
  expect(hits[0].time).toBeCloseTo(.0032, 7)
  expect(hits[0].speed).toBeCloseTo(80, 6)
  const u = a.body.velocity, v = b.body.velocity
  expect(2*u.x + v.x).toBeCloseTo(170)
  expect(2*u.z + v.z).toBeCloseTo(0)
  expect(2*(u.x*u.x + u.z*u.z) + v.x*v.x + v.z*v.z).toBeCloseTo(16300)
  expect(u.z).toBeLessThan(0)
})

it('replays a three-body pass, wall rebound and return in order', () => {
  function run(dt: number) {
    const team = [disk(0, 70), disk(.2, 0), disk(.4, 0)]
    const arena = createDiskArena(team, [{ a: { x:.7,z:-1 }, b: { x:.7,z:1 }, bounce:1, material:'bank' }], 1)
    const clock = createFixedClock()
    const log: string[] = []
    for (let i = 0; i < Math.round(.1 / dt); i++) clock.advance(dt, step => {
      for (const hit of arena.step(step)) log.push(hit.a + ':' + (hit.b ?? hit.material))
    })
    expect(log).toEqual(['0:1','1:2','2:bank','1:2','0:1'])
    expect(team[0].body.velocity.x).toBeCloseTo(-70)
    return team
  }
  const first = run(1/30)
  for (const hz of [60,120]) expect(run(1/hz)).toEqual(first)
})

it('lets two players drive a pass without recoiling or applying an impact twice', () => {
  const left = { ...disk(0, 3), kinematic: true }
  const right = { ...disk(1, -1), kinematic: true }
  const puck = disk(.2, 0)
  const arena = createDiskArena([left,right,puck], [], 1)
  const hits = arena.step(.13)
  expect(hits.map(h => h.a)).toEqual([2,2])
  expect(hits.map(h => h.b)).toEqual([0,1])
  expect(puck.body.velocity.x).toBeCloseTo(-8)
  expect(left.body.velocity.x).toBe(3)
  expect(right.body.velocity.x).toBe(-1)
  expect(right.body.position.x).toBeCloseTo(.87)
  expect(arena.step(0)).toEqual([])
})

it('shares the closing speed of two opposing paddles without a runaway rebound', () => {
  const left = { ...disk(.32, 3), kinematic: true }
  const right = { ...disk(.68, -1), kinematic: true }
  const puck = disk(.5, 0)
  const free = disk(-1, 1)
  const arena = createDiskArena([left, right, puck, free], [], 1)
  expect(arena.step(.045).map(h => h.b)).toEqual([0, 1])
  expect(puck.body.velocity.x).toBeCloseTo(1)
  expect(free.body.position.x).toBeCloseTo(-.955)
})

it('finishes a separate rebound even when another puck exhausts its collision budget', () => {
  const rails = [-.051, .051, -.93].map(x => ({ a: { x, z: -1 }, b: { x, z: 1 } }))
  const free = disk(-1, 3)
  const arena = createDiskArena([disk(0, 10), free], rails, 1)
  arena.step(1 / 120)
  expect(free.body.velocity.x).toBeCloseTo(-3)
  expect(free.body.position.x).toBeCloseTo(-.985)
})

it('keeps the rest of the arena moving when a paddle pins two pucks against a rail', () => {
  const driver = { ...disk(.6, 1), kinematic: true }
  const pucks = [disk(.78, 0), disk(.9, 0)]
  const free = disk(-10, 6)
  const rail = { a: { x: 1, z: -1 }, b: { x: 1, z: 1 } }
  const arena = createDiskArena([driver, ...pucks, free], [rail])
  for (let i = 0; i < 120; i++) arena.step(1 / 120)
  expect(free.body.position.x).toBeCloseTo(-4)
  expect(driver.body.position.x).toBeCloseTo(1.6)
  expect(pucks[0].body.position.x).toBeCloseTo(.85)
  expect(pucks[1].body.position.x).toBeCloseTo(.95)
  expect(arena.step(1 / 120)).toEqual([])
})

it('separates overlapping teammates moving together without inventing an impact', () => {
  const riders = [disk(0, 0), disk(.06, 0)]
  for (const rider of riders) rider.body.velocity.z = 12
  const arena = createDiskArena(riders)
  expect(arena.step(1 / 120)).toEqual([])
  expect(riders[1].body.position.x - riders[0].body.position.x).toBeCloseTo(.1)
  for (const rider of riders) expect(rider.body.velocity).toEqual({ x: 0, z: 12 })
})

it('keeps a simultaneous squeeze symmetric regardless of rider order', () => {
  for (const order of [[0, 1, 2], [1, 0, 2], [2, 1, 0]]) {
    const riders = [disk(-.15, 12), disk(0, 0), disk(.15, -12)]
    const hits = createDiskArena(order.map(i => riders[i])).step(1 / 120)
    expect(hits.map(hit => hit.speed)).toEqual([12, 12])
    expect(riders[1].body.position.x).toBeCloseTo(0, 8)
    riders.forEach((rider, i) => expect(rider.body.velocity.x).toBeCloseTo((i - 1) * 6, 6))
  }
})

it.each([0, .5])('reports a single rail strike through a pile-up with bounce %s', bounce => {
  const riders = [disk(.8, 10), disk(.95, 0)]
  for (const rider of riders) rider.body.velocity.z = 4
  const rail = { a: { x: 1, z: -1 }, b: { x: 1, z: 1 }, material: 'rail' }
  const arena = createDiskArena(riders, [rail], bounce)
  const hits = arena.step(1 / 120)
  expect(hits.map(hit => hit.b ?? hit.material)).toEqual([1, 'rail'])
  expect(hits[1].speed).toBeCloseTo(5 * (1 + bounce))
  expect(arena.step(1 / 120)).toEqual([])
  for (const rider of riders) expect(rider.body.velocity.z).toBe(4)
  riders[1].body.velocity.x = 4
  expect(arena.step(1 / 120).filter(h => h.material === 'rail')).toHaveLength(1)
})

it('counts a simultaneous push through a row of touching pucks once per contact', () => {
  const pucks = Array.from({ length: 6 }, (_, i) => disk(.95 - i * .1, 0))
  const driver = { ...disk(.2, 2), kinematic: true }
  const arena = createDiskArena([...pucks, driver], [{ a: { x: 1, z: -1 }, b: { x: 1, z: 1 } }])
  const hits = Array.from({ length: 15 }, () => arena.step(1 / 120)).flat()
  expect(hits).toHaveLength(pucks.length + 1)
  pucks.forEach((p, i) => expect(p.body.position.x).toBeCloseTo(.95 - i * .1))
})

it.each([.95, .949, .94, .9])('keeps a pinned puck at %s from scoring repeatedly or freezing other players', x => {
  const driver = { ...disk(.75, 2), kinematic: true }
  const puck = disk(x, 0)
  const free = disk(-1, 1)
  const arena = createDiskArena([driver, puck, free], [{ a: { x: 1, z: -1 }, b: { x: 1, z: 1 } }], 1)
  const hits = arena.step(.06)
  expect(hits.map(h => h.b)).toEqual([0, undefined])
  expect(puck.body.velocity.x).toBeCloseTo(0)
  expect(puck.body.position.x).toBeCloseTo(.95)
  expect(driver.body.position.x).toBeCloseTo(.87)
  expect(free.body.position.x).toBeCloseTo(-.94)
  expect(arena.step(.01)).toEqual([])
  driver.body.velocity.x = -2
  arena.step(.04)
  driver.body.velocity.x = 2
  expect(arena.step(.03).map(h => h.b)).toEqual([0, undefined])
  arena.reset()
  driver.body.position.x = .85
  expect(arena.step(.01).map(h => h.b)).toEqual([0, undefined])
})
