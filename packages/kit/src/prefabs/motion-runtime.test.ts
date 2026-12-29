import { AvatarAnchorPointType, type Entity } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { beforeEach, expect, it, vi } from 'vitest'
import { createArenaSweep } from '../../runtime-modules/pure/arena'
import { makeCourse } from '../../runtime-modules/pure/course'
import { courseSurface } from '../../runtime-modules/pure/courseSurface'
import { createGroupCamera } from '../../runtime-modules/pure/groupCamera'
import { createMotionController } from '../../runtime-modules/motion'
import { createControl } from '../../runtime-modules/control'
import { createGameCamera } from '../../runtime-modules/gameCamera'

const sdk = vi.hoisted(() => ({
  located: true,
  position: { x: 0, y: 0, z: 0 },
  time: 0,
  info: {},
  camera: { virtualCameraEntity: 8 as number | undefined },
  lens: { fov: 60 },
  next: 21,
  systems: new Set<(dt: number) => void>(),
  getProp: vi.fn(),
  attach: vi.fn(),
  transform: vi.fn(),
  mark: vi.fn(),
  hide: vi.fn(),
  remove: vi.fn(),
  sound: vi.fn(),
  burst: vi.fn()
}))
vi.mock('../../runtime-modules/juice', () => ({ burst: sdk.burst }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { RootEntity: 0, PlayerEntity: 1, CameraEntity: 2, addEntity: () => sdk.next++, removeEntity: sdk.remove,
    addSystem: (f: (dt: number) => void) => sdk.systems.add(f), removeSystem: (f: (dt: number) => void) => sdk.systems.delete(f) },
  AvatarAnchorPointType: { AAPT_SPINE2: 8 },
  AvatarAttach: { create: sdk.attach },
  Transform: { create: sdk.transform, get: sdk.getProp, getMutable: sdk.getProp, getMutableOrNull: sdk.getProp, getOrNull: () => sdk.located ? { position: sdk.position } : null, createOrReplace: sdk.transform, deleteFrom: sdk.hide },
  MeshRenderer: { setBox: sdk.mark },
  Material: { setPbrMaterial: vi.fn() },
  AvatarMovementInfo: { getOrNull: () => ({ ...sdk.info, previousStepTime: sdk.time }) },
  MainCamera: { getOrNull: () => sdk.camera, createOrReplace: (_: number, value: typeof sdk.camera) => { sdk.camera = value } },
  VirtualCamera: { get: () => sdk.lens, getMutable: () => sdk.lens, create: (_: number, value: typeof sdk.lens) => { sdk.lens = value } },
  AudioSource: { createOrReplace: sdk.sound }
}))

beforeEach(() => {
  for (const delayed of sdk.systems) delayed(1.1)
  vi.clearAllMocks()
  sdk.located = true
  sdk.position = { x: 0, y: 0, z: 0 }
  sdk.camera = { virtualCameraEntity: 8 }
  sdk.info = {}
  sdk.next = 21
})

it('keeps the rider on a scrape, throws them clear on a hard hit and restores the same gear', () => {
  const initial = { parent: 7, position: Vector3.create(8, 0, 2), rotation: Quaternion.Identity() }
  const gear = structuredClone(initial)
  sdk.getProp.mockReturnValue(gear)
  const offset = Vector3.create(0, .2, 0)
  const contacts: number[] = []
  const pilot = createMotionController({
    rider: { gear: 3 as Entity, offset, ejectSpeed: 6 },
    onContact(hit) { if (hit.kind === 'impact') contacts.push(hit.speed!) },
    sweep: (_, to) => to.x >= 1 ? {
      point: { ...to, x: 1 }, normal: Vector3.Left(), material: 'stone'
    } : undefined,
    tune: { drag: 0, friction: 0 }, camera: false
  })
  function tick(hz: number) {
    sdk.time = 1 / hz
    const f = pilot.update(sdk.time, { drive: 1, turn: 1 })!
    sdk.position = f.position
    return f
  }
  pilot.impulse(Vector3.create(3, 0, 18))
  for (let i = 0; i < 20; i++) tick(30)
  expect(contacts[0]).toBeGreaterThan(0)
  expect(gear.parent).toBe(1)
  expect(pilot.crashed).toBe(false)
  const replay = (hz: number) => {
    pilot.reset()
    sdk.position = Vector3.Zero()
    pilot.impulse(Vector3.create(12, 0, 8))
    for (let i = 0; i < hz / 2; i++) tick(hz)
    expect(pilot.crashed).toBe(true)
    expect(gear.parent).toBe(0)
    expect(sdk.position.y).toBeGreaterThan(.5)
    expect(sdk.position.x).toBeLessThan(0)
    expect(gear.position.z).toBeGreaterThan(1)
    expect(Vector3.distance(sdk.position, gear.position)).toBeGreaterThan(1)
    expect(pilot.impact(10, Vector3.Left())).toBe(false)
    return { rider: sdk.position, gear: { ...gear.position } }
  }
  expect(replay(30)).toEqual(replay(120))
  pilot.reset(90)
  sdk.position = Vector3.Zero()
  tick(60)
  expect(gear).toMatchObject({ parent: 1, position: offset })
  expect(pilot.impact(2, Vector3.Right())).toBe(false)
  expect(pilot.impact(8, Vector3.Right())).toBe(true)
  expect(tick(60).velocity.x).toBeGreaterThan(0)
  pilot.stop()
  expect(gear).toEqual(initial)
})

it('keeps worn gear on one animated joint through a fall and releases it on retry and exit', () => {
  const initial = { parent: 7, position: Vector3.create(8, 1, 2), rotation: Quaternion.Identity() }
  const gear = structuredClone(initial)
  sdk.getProp.mockReturnValue(gear)
  const offset = Vector3.create(0, 0, -.25)
  const anchorPointId = AvatarAnchorPointType.AAPT_SPINE2
  const pilot = createMotionController({ rider: { gear: 3 as Entity, anchorPointId, offset }, camera: false })
  sdk.time = 1 / 60
  pilot.update(sdk.time, {})
  const first = gear.parent
  expect(sdk.attach).toHaveBeenCalledWith(first, { anchorPointId })
  expect(pilot.impact(15, Vector3.Left())).toBe(false)
  pilot.update(sdk.time, { coast: 6 })
  expect(gear).toMatchObject({ parent: first, position: offset })
  pilot.reset()
  expect(gear).toEqual(initial)
  pilot.update(sdk.time, {})
  const second = gear.parent
  expect(second).not.toBe(first)
  pilot.stop()
  expect(gear).toEqual(initial)
  expect(sdk.remove.mock.calls).toEqual([[first], [second]])
})

it('throws a rider before the solid rail can stop the avatar capsule', () => {
  sdk.getProp.mockReturnValue({ parent: 0, position: Vector3.Zero(), rotation: Quaternion.Identity() })
  const track = makeCourse([[0, 0, 0], [0, 0, 40]])
  const pilot = createMotionController({
    ...courseSurface(track, 10), heading: 90, camera: false,
    rider: { gear: 3 as Entity, ejectSpeed: 8, canEject: hit => hit?.material === 'rail' }
  })
  sdk.position = Vector3.create(4, 0, 12)
  sdk.time = 1 / 60
  pilot.impulse(Vector3.create(10, 0, 0))
  for (let i = 0; i < 5 && !pilot.crashed; i++) {
    const frame = pilot.update(sdk.time, {})!
    // A rail extending 15 cm onto the road stops the avatar centre 45 cm from the edge.
    expect(frame.position.x).toBeLessThanOrEqual(4.55)
    sdk.position = frame.position
  }
  expect(pilot.crashed).toBe(true)
  pilot.stop()
})

it.each([undefined, 6])('resolves a hard hit during a scrape cooldown with ejectSpeed %s', ejectSpeed => {
  const gear = { parent: 0, position: Vector3.Zero(), rotation: Quaternion.Identity() }
  sdk.getProp.mockReturnValue(gear)
  const pilot = createMotionController({
    rider: { gear: 3 as Entity, ejectSpeed },
    sweep(_, to) {
      if (to.x > .01) return { point: { ...to, x: .01 }, normal: Vector3.Left() }
      if (to.z > .5) return { point: { ...to, z: .5 }, normal: Vector3.Backward() }
    },
    tune: { drag: 0, friction: 0 }, camera: false
  })
  sdk.time = 1 / 60
  pilot.impulse(Vector3.create(2, 0, 10))
  const effects = []
  for (let i = 0; i < 5; i++) {
    const frame = pilot.update(sdk.time, {})!
    sdk.position = frame.position
    effects.push(...frame.contacts)
  }
  expect(effects).toMatchObject([{ kind: 'impact', normal: Vector3.Left() }])
  expect(pilot.crashed).toBe(ejectSpeed !== undefined)
  expect(gear.parent).toBe(ejectSpeed === undefined ? 1 : 0)
  pilot.stop()
  expect(gear.parent).toBe(0)
})

it('decides ejection at contact before the rebound sweeps the remaining distance', () => {
  sdk.getProp.mockReturnValue({ parent: 0, position: Vector3.Zero(), rotation: Quaternion.Identity() })
  let touching = false
  const allowed = vi.fn(() => touching)
  const pilot = createMotionController({
    rider: { gear: 3 as Entity, ejectSpeed: 5, canEject: allowed },
    sweep(from, to) {
      touching = to.z >= .04
      if (touching) return {
        point: { ...to, z: .04 }, normal: Vector3.Backward(), material: 'stone',
        fraction: (.04 - from.z) / (to.z - from.z), bounce: .2
      }
    },
    camera: false
  })
  pilot.impulse(Vector3.create(0, 0, 10))
  pilot.update(1 / 60, {})
  expect(touching).toBe(false)
  expect(pilot.crashed).toBe(true)
  expect(allowed).toHaveBeenCalledWith(expect.objectContaining({ material: 'stone' }))
  pilot.stop()
})

it('lets a hit interrupt a custom controller and follows the separation through respawn', () => {
  const drive = vi.fn()
  const pilot = createMotionController({
    integrate: drive,
    camera: { lookAhead: 0, focus: frame => frame.speed > 0 ? { x: 2, y: 0, z: 0 } : undefined },
    tune: { maxSpeed: 2, gravity: 3 }
  })
  sdk.time = 1 / 30
  pilot.impulse({ x: 6, y: 1.5, z: 0 })
  for (let i = 0; i < 30; i++) {
    const f = pilot.update(sdk.time, { coast: 5, drive: 1, jump: true })!
    sdk.position = f.position
  }
  expect(drive).not.toHaveBeenCalled()
  expect(sdk.position.x).toBeCloseTo(6)
  expect(sdk.position.y).toBeCloseTo(0)
  const before = sdk.camera.virtualCameraEntity
  pilot.reset(95, .35)
  sdk.position = { x: 10, y: 0, z: 20 }
  const f = pilot.update(sdk.time, {})!
  expect(drive).toHaveBeenCalledTimes(4)
  expect(f.speed).toBe(0)
  expect(f.heading).toBe(95)
  expect(sdk.camera.virtualCameraEntity).toBe(before)
  const distance = () => Vector3.distance(sdk.position, sdk.transform.mock.calls.at(-1)![1].position)
  const first = distance()
  expect(first).toBeGreaterThan(3)
  for (let i = 0; i < 15; i++) pilot.update(sdk.time, {})
  expect(distance()).toBeGreaterThan(first)
  expect(distance()).toBeCloseTo(Math.hypot(4.8, 2.4))
  pilot.stop()
  expect(sdk.camera.virtualCameraEntity).toBe(8)
})

it('turns a placed wheel around the hub and preserves an off-centre model through repeated reversals', () => {
  const wheel = createControl({ axis: [0, 0, 1], range: [-90, 90], pivot: [0, 1.22, .4],
    grips: [{ at: [.34, 1.22, .4], axis: [0, 1, 0], back: [1, 0, 0] }] })
  const feet = Vector3.create(32, 9, 14)
  const hub = Vector3.create(32.4, 10.22, 14)
  const heading = Quaternion.fromEulerDegrees(0, 90, 0)
  const prop = { position: { ...hub }, rotation: heading }
  const rim = { position: { ...hub, z: 13.66 }, rotation: heading }
  sdk.getProp.mockImplementation((e: number) => e === 3 ? prop : rim)
  for (const angle of [90, -90, 0, 90, 0]) {
    const f = wheel.sample(angle, feet, 90)
    f.applyTo(3 as Entity)
    f.applyTo(4 as Entity)
    expect(Vector3.distance(prop.position, hub)).toBeLessThan(.0001)
    expect(rim.position.y).toBeCloseTo(hub.y + Math.sign(angle) * .34)
    expect(rim.position.z).toBeCloseTo(angle ? 14 : 13.66)
    expect(Vector3.rotate(Vector3.Right(), prop.rotation).y).toBeCloseTo(Math.sign(angle))
  }
})

it('drives a control from actual feet in the rotated station frame and lets go on teleport', () => {
  const control = createControl({ range: [-1, 1], axis: [1, 0, 0], travel: .8,
    grips: [{ at: [.22, 1.18, .42], axis: [0, 1, 0], back: [1, 0, 0] }] })
  const origin = { x: 2, y: 1, z: 3 }
  sdk.position = { ...origin }
  expect(control.sample(0, origin).movement).toBeUndefined()
  for (const dt of [1/30, 1/60, 1/120]) {
    sdk.info = { stepTime: dt }
    for (const value of [0, .05, .1, .05, 0, -.05, -.05, 0]) {
      const f = control.sample(value, origin, 90)
      const v = f.movement!.velocity
      sdk.position.z += v.z * dt
      expect(sdk.position.z).toBeCloseTo(3 - .8 * value)
      expect(sdk.position.z + f.grips.RightGrip.at[0]).toBeCloseTo(3 - value - .22)
      expect(f.movement!.orientation).toBe(270)
    }
  }
  sdk.info = { stepTime: 1/120 }
  const end = control.sample(1, origin)
  expect(end.playbackTime).toBeGreaterThan(2.4 - 1/30)
  expect(end.playbackTime).toBeLessThan(2.4)
  expect(end.movement!.velocity.x).toBeCloseTo(8)
  expect(control.sample(-1, origin).movement!.velocity.x).toBeCloseTo(-8)
  sdk.info = { stepTime: .6 }
  expect(control.sample(0, origin).movement).toBeUndefined()
  sdk.info = { stepTime: 1/60 }
  sdk.position.z += 5
  expect(control.sample(0, origin).movement).toBeUndefined()
})

it('replays one takeoff and landing at different render rates and emits one matched cue', () => {
  function replay(hz: number, gaps = false) {
    const events: string[] = []
    const motion = createMotionController({
      camera: false,
      onContact(event) {
        events.push(event.kind)
        if (event.kind === 'land') return { sound: 'drop.ogg', burst: 'dust' }
      }
    })
    sdk.position = { x: 0, y: 0, z: 0 }
    function update(i: number) {
      sdk.time = gaps ? (i % 10 === 9 ? 11 : 1) / 120 : 1 / hz
      return motion.update(1 / 60, { drive: 1, turn: i >= hz ? 0.25 : 0, jump: i === 0 })!
    }
    let last = update(0)
    for (let i = 1; i < 2 * hz; i++) {
      sdk.position = last.position
      last = update(i)
    }
    expect(events).toEqual(['jump', 'land'])
    motion.stop()
    return last.position
  }
  const baseline = replay(60)
  expect(replay(30)).toEqual(baseline)
  expect(replay(120)).toEqual(baseline)
  expect(replay(60, true)).toEqual(baseline)
  expect(sdk.sound).toHaveBeenCalledTimes(4)
  expect(sdk.burst).toHaveBeenCalledTimes(4)
  expect(sdk.burst.mock.calls[0][0].y).toBe(0)
  expect(sdk.burst.mock.calls[0][2].amount).toBeGreaterThan(1)
  expect(sdk.sound.mock.calls[0][1].volume).toBeGreaterThan(0.5)
  expect(sdk.camera.virtualCameraEntity).toBe(8)
})

it('reaches the far ledge on three timed releases and falls short on early ones', () => {
  function cross(hz: number, releasePast: number) {
    const pilot = createMotionController({
      camera: false, tune: { gravity: 13, drag: 0 },
      surface: (_x, z) => z <= 0 ? { height: 12 } : z >= 56 && z <= 71 ? { height: 9 } : undefined
    })
    sdk.time = 1 / hz
    sdk.info = { stepTime: sdk.time }
    sdk.position = { x: 0, y: 12, z: 0 }
    pilot.impulse({ x: 0, y: 0, z: 12 })
    let next = 10, freeUntil = 0
    for (let tick = 0; tick < 7 * hz; tick++) {
      if (sdk.position.z >= next + releasePast) {
        next += 20
        freeUntil = tick + 0.2 * hz
      }
      const tether = next <= 50 && tick >= freeUntil ? { anchor: { x: 0, y: 23, z: next } } : undefined
      const frame = pilot.update(sdk.time, { tether })!
      sdk.position = Vector3.add(sdk.position, Vector3.scale(frame.movement.velocity, sdk.time))
      if (frame.contacts.some(c => c.kind === 'land')) return 'land'
      if (sdk.position.y < 2) return 'fall'
    }
    return 'still swinging'
  }
  for (const hz of [30, 60, 144]) {
    expect(cross(hz, 3)).toBe('fall')
    expect(cross(hz, 5)).toBe('land')
    expect(cross(hz, 13)).toBe('still swinging')
  }
})

it('keeps the player and camera at the finish while controls are held, then starts cleanly', () => {
  sdk.time = 1 / 60
  sdk.info = { stepTime: sdk.time }
  const pilot = createMotionController({ heading: 15 })
  pilot.impulse({ x: 0, y: 0, z: 15 })
  const run = pilot.update(sdk.time, { drive: 1 })!
  sdk.position = { ...run.position }
  const owner = sdk.camera.virtualCameraEntity
  const controls = { hold: true, drive: 1, jump: true }
  for (let i = 0; i < 120; i++) {
    const result = pilot.update(sdk.time, controls)!
    expect(result.movement.velocity).toEqual({ x: 0, y: 0, z: 0 })
    expect(result.position).toEqual(sdk.position)
    expect(result.contacts).toEqual([])
    expect(sdk.camera.virtualCameraEntity).toBe(owner)
  }
  const released = pilot.update(sdk.time, { jump: true })!
  expect(released.speed).toBe(0)
  expect(released.contacts).toEqual([])
  sdk.position = { x: 0, y: 0, z: -15 }
  pilot.reset()
  const next = pilot.update(sdk.time, { drive: 1 })!
  expect(next.speed).toBeGreaterThan(0)
  expect(next.speed).toBeLessThan(1)
  expect(next.position.z).toBeCloseTo(-15)
  pilot.stop()
  expect(sdk.camera.virtualCameraEntity).toBe(8)
})

it('launches a mount from a countdown at floor level with the rider above the wheels', () => {
  sdk.time = 1 / 60
  sdk.info = { stepTime: sdk.time }
  const pilot = createMotionController({ camera: false, footHeight: .36, surface: () => ({ height: 0 }) })
  expect(pilot.update(sdk.time, { hold: true })).toMatchObject({ elapsed: 0, movement: { velocity: { y: 0 } } })
  for (let i = 0; i < 60; i++) {
    const frame = pilot.update(sdk.time, { drive: 1 })!
    expect(frame.elapsed).toBeCloseTo(sdk.time)
    expect(frame.grounded).toBe(true)
    const v = frame.movement.velocity
    sdk.position.y += v.y * sdk.time
    sdk.position.z += v.z * sdk.time
  }
  expect(sdk.position.z).toBeGreaterThan(1)
  expect(sdk.position.y).toBeCloseTo(.36, 1)
})

it('can drive after a retry when the engine holds the feet just above the course', () => {
  const pilot = createMotionController({ camera: false, surface: () => ({ height: 10 }), tune: { gravity: 20 } })
  sdk.position.y = 10.021
  sdk.time = 0.0165
  sdk.info = { stepTime: sdk.time }
  for (let i = 0; i < 60; i++) {
    const { velocity } = pilot.update(sdk.time, { drive: 1 })!.movement
    sdk.position.z += velocity.z * sdk.time
    sdk.info = { stepTime: sdk.time, requestedVelocity: velocity, actualVelocity: { ...velocity, y: 0 } }
  }
  expect(sdk.position.z).toBeGreaterThan(1)
})

it('lays a bounded pair of wheel tracks on the bank only during slip and clears them on exit', () => {
  const pilot = createMotionController({
    camera: false, footHeight: 0.15, skidMarks: { track: 0.24, rear: 0.43, width: 0.05 },
    surface: (x, z) => ({ height: x * 0.1 - z * 0.04, dx: 0.1, dz: -0.04 }),
    tune: { turnRadius: 10 }
  })
  sdk.time = 1 / 60
  sdk.position.y = 0.15
  function ride(turn = 0, slide = false, jump = false) {
    const frame = pilot.update(sdk.time, { drive: 1, turn, slide, jump })!
    sdk.position = { ...frame.position, y: frame.position.y + 0.15 }
    return frame
  }
  expect(ride(0, true).grounded).toBe(true)
  for (let i = 0; i < 90; i++) ride()
  expect(sdk.mark).not.toHaveBeenCalled()
  for (let i = 0; i < 240; i++) ride(0.7, true)
  const marks = new Set(sdk.mark.mock.calls.map(([entity]) => entity))
  expect(marks.size).toBeGreaterThan(1)
  expect(sdk.transform.mock.calls.length).toBeGreaterThan(marks.size)
  for (const [, { position: p }] of sdk.transform.mock.calls) {
    const clearance = p.y - (p.x * .1 - p.z * .04)
    expect(clearance).toBeGreaterThan(0)
    expect(clearance).toBeLessThan(.03)
  }
  sdk.transform.mockClear()
  for (let i = 0; i < 20; i++) ride(1, true, true)
  expect(sdk.transform).not.toHaveBeenCalled()
  for (let i = 0; i < 120; i++) ride()
  expect(new Set(sdk.hide.mock.calls.map(([entity]) => entity))).toEqual(marks)
  pilot.stop()
  expect(new Set(sdk.remove.mock.calls.map(([entity]) => entity))).toEqual(marks)
})

it('unwinds a bank gradually on takeoff while responding to a jump on the first step', () => {
  const pilot = createMotionController({ camera: false, surface: x => ({ height: 0.4 * x, dx: 0.4 }) })
  sdk.time = 1 / 60
  const rest = pilot.update(sdk.time, {})!
  sdk.position = rest.position
  const air = pilot.update(sdk.time, { jump: true })!
  expect(air.contacts.map(c => c.kind)).toEqual(['jump'])
  expect(air.movement.velocity.y).toBeGreaterThan(4)
  expect(Math.abs(rest.movement.tiltRoll)).toBeGreaterThan(20)
  expect(Math.abs(rest.movement.tiltRoll - air.movement.tiltRoll)).toBeLessThan(3)
  let later = air
  for (let i = 0; i < 24; i++) {
    sdk.position = later.position
    later = pilot.update(sdk.time, {})!
  }
  expect(later.movement.tiltRoll).toBeCloseTo(0, 1)
  pilot.reset()
  sdk.position = { x: 0, y: 0, z: 0 }
  expect(pilot.update(sdk.time, {})!.movement.tiltRoll).toBeCloseTo(rest.movement.tiltRoll)
  pilot.stop()
})

it('discards a pre-spawn push on takeover and keeps the deliberate launch', () => {
  const pilot = createMotionController({ camera: false, surface: () => undefined, tune: { gravity: 0, drag: 0 } })
  sdk.info = { externalVelocity: { x: 16.78, y: 13.37, z: 0 } }
  pilot.impulse({ x: 0, y: 0, z: 4 })
  expect(pilot.update(1 / 60, {})?.velocity).toEqual({ x: 0, y: 0, z: 4 })
  pilot.stop()
})

it('accepts engine collisions and new impulses without pulling the player back through a wall', () => {
  const pilot = createMotionController({ camera: false })
  sdk.time = 1 / 60
  pilot.update(1 / 60, { jump: true })
  sdk.position.y = 0.02
  sdk.info = {
    requestedVelocity: { x: 0, y: 5, z: 8 },
    actualVelocity: { x: 0, y: 0, z: 0 },
    externalVelocity: { x: 2, y: 0, z: 0 }
  }
  const frame = pilot.update(1 / 60, {})!
  expect(frame.movement.velocity.z).toBe(0)
  expect(frame.movement.velocity.x).toBeGreaterThan(1.9)
  expect(frame.movement.velocity.y).toBeLessThan(0)
  pilot.stop()
})

it('keeps a short tap between ticks, resynchronizes over a pause and respects later camera ownership', () => {
  const pilot = createMotionController()
  sdk.time = 1 / 240
  expect(pilot.update(0, { jump: true })!.contacts).toEqual([])
  expect(pilot.update(0, {})!.contacts.map(e => e.kind)).toEqual(['jump'])
  expect(sdk.camera.virtualCameraEntity).toBe(21)
  expect(sdk.lens).toMatchObject({ defaultTransition: { transitionMode: { $case: 'time', time: 0.4 } } })
  sdk.position = { x: 80, y: 8, z: 15 }
  sdk.time = 1
  const cut = pilot.update(1, {})!
  expect(cut.movement.velocity).toEqual({ x: 0, y: 0, z: 0 })
  expect(sdk.transform.mock.calls.at(-1)![1].position.x).toBeCloseTo(80)
  pilot.stop()
  expect(sdk.camera.virtualCameraEntity).toBe(8)
  expect(sdk.remove).not.toHaveBeenCalled()
  sdk.time = 1 / 60
  pilot.update(1 / 60, {})
  for (const delayed of sdk.systems) delayed(1.1)
  expect(sdk.remove).toHaveBeenCalledWith(21)
  expect(sdk.camera.virtualCameraEntity).toBe(22)
  sdk.camera.virtualCameraEntity = 31
  pilot.stop()
  expect(sdk.camera.virtualCameraEntity).toBe(31)
  for (const delayed of sdk.systems) delayed(1.1)
  expect(sdk.remove).toHaveBeenCalledWith(22)
  expect(sdk.systems.size).toBe(1)
})

it('anchors an aiming camera to the live avatar and places the reticle on its scoring ray', () => {
  const camera = createGameCamera()
  sdk.located = false
  expect(camera.aimOverShoulder(0)).toBeUndefined()
  expect(sdk.camera.virtualCameraEntity).toBe(8)
  sdk.located = true
  sdk.position = { x: 31.55, y: 6, z: 25.1 }
  for (const yaw of [-180, -59, 0, 40, 90]) for (const pitch of [-20, 0, 25]) {
    const view = camera.aimOverShoulder(yaw, pitch)!
    const { position, rotation } = view
    expect(sdk.transform).toHaveBeenLastCalledWith(21, { position, rotation })
    const r = yaw * Math.PI / 180
    const offset = Vector3.subtract(position, sdk.position)
    expect(offset.x * Math.cos(r) - offset.z * Math.sin(r)).toBeCloseTo(1.1)
    const ray = Vector3.rotate(Vector3.Forward(), rotation)
    expect(Vector3.distance(view.pointAt(4), Vector3.add(position, Vector3.scale(ray, 4)))).toBeLessThan(.001)
    expect(ray.y).toBeCloseTo(-Math.sin(pitch * Math.PI / 180))
  }
  sdk.position = { x: 4, y: 1, z: 5 }
  const turned = camera.aimOverShoulder(90, 0, 'left')!
  expect(turned.position.x).toBeCloseTo(1.2)
  expect(turned.position.z).toBeCloseTo(6.1)
  expect(sdk.camera.virtualCameraEntity).toBe(21)
  camera.release()
  expect(sdk.camera.virtualCameraEntity).toBe(8)
})

it('updates the same camera while moving and skips a released view when leaving a nested shot', () => {
  const pose = { position: sdk.position, rotation: { x: 0, y: 0, z: 0, w: 1 } }
  const aim = createGameCamera(0.6)
  aim.set(pose)
  expect(sdk.lens).toMatchObject({ fov: 60, defaultTransition: { transitionMode: { time: 0.6 } } })
  aim.set({ ...pose, fov: 42 })
  expect(sdk.lens.fov).toBe(42)
  const result = createGameCamera(0)
  result.set(pose)
  expect(sdk.camera.virtualCameraEntity).toBe(22)
  expect(sdk.lens).toMatchObject({ defaultTransition: { transitionMode: { time: 0 } } })
  aim.release()
  expect(sdk.camera.virtualCameraEntity).toBe(22)
  result.release()
  result.release()
  expect(sdk.camera.virtualCameraEntity).toBe(8)
  for (const delayed of sdk.systems) delayed(1.1)
  expect(sdk.remove).toHaveBeenCalledTimes(2)
  for (const delayed of sdk.systems) delayed(1.1)
  expect(sdk.remove).toHaveBeenCalledTimes(2)
})

it('allows an instant start and restores the active motion view on leaving a temporary shot', () => {
  const pilot = createMotionController({ cameraTransitionSeconds: 0 })
  sdk.time = 1 / 60
  pilot.update(sdk.time, {})
  expect(sdk.lens).toMatchObject({ defaultTransition: { transitionMode: { time: 0 } } })
  const shot = createGameCamera()
  shot.set({ position: sdk.position, rotation: { x: 0, y: 0, z: 0, w: 1 } })
  pilot.update(sdk.time, {})
  expect(sdk.camera.virtualCameraEntity).toBe(22)
  shot.release()
  expect(sdk.camera.virtualCameraEntity).toBe(21)
  pilot.stop()
  expect(sdk.camera.virtualCameraEntity).toBe(8)
})

it('restores an unbound camera after Play initializes without stealing from a cutscene', () => {
  sdk.time = 1 / 60
  const pilot = createMotionController({ camera: createGroupCamera({ targets: () => [] }) })
  pilot.update(0, {})
  sdk.camera = { virtualCameraEntity: undefined }
  pilot.update(sdk.time, {})
  expect(sdk.camera.virtualCameraEntity).toBe(21)
  sdk.camera = { virtualCameraEntity: 52 }
  pilot.update(sdk.time, {})
  pilot.stop()
  expect(sdk.camera.virtualCameraEntity).toBe(52)
})

it('delivers the whole swept path over the actual engine step including each reversal', () => {
  const pilot = createMotionController({
    camera: createGroupCamera({ targets: () => [] }),
    sweep: createArenaSweep(0.4, [-1.4, 1.4].map(z => ({
      a: { x: -3, z }, b: { x: 3, z }, bounce: 1
    }))),
    tune: { friction: 0, drag: 0 }
  })
  pilot.impulse({ x: 0, y: 0, z: 14 })
  const steps = [0.04, 0.042, 0.03, 0.018, 0.037, 0.014, 0.03, 0.034, 0.032, 0.016, 0.032, 0.041]
  sdk.time = 0.025
  let hits = 0, elapsed = 0, error = 0
  for (let i = 0; i < 180; i++) {
    const stepTime = steps[i % steps.length]
    sdk.info = { stepTime }
    const f = pilot.update(1 / 60, { move: { x: 0, z: 0 } })!
    sdk.position.z += f.movement.velocity.z * stepTime
    hits += f.contacts.length
    elapsed += stepTime
    error = Math.max(error, Math.abs(f.position.z - sdk.position.z))
    sdk.time = stepTime
  }
  expect(error).toBeLessThan(0.01)
  expect(hits).toBe(Math.floor((14 * elapsed + 1) / 2))
  pilot.stop()
})

it('settles after a late stop without driving farther past the impact', () => {
  const pilot = createMotionController({
    camera: false,
    sweep: createArenaSweep(.5, [{ a: { x: -2, z: 1.5 }, b: { x: 2, z: 1.5 } }]),
    tune: { friction: 0, drag: 0 }
  })
  const stepTime = 1 / 60
  sdk.info = { stepTime }
  sdk.time = stepTime
  pilot.impulse({ x: 0, y: 0, z: 18 })
  const launch = pilot.update(stepTime, {})!
  sdk.time = 5 * stepTime
  sdk.position.z += launch.movement.velocity.z * sdk.time
  expect(sdk.position.z).toBeCloseTo(1.5)
  for (let i = 0; i < 15; i++) {
    const frame = pilot.update(sdk.time, {})!
    expect(frame.contacts).toHaveLength(i === 0 ? 1 : 0)
    expect(frame.movement.velocity.z).toBeLessThanOrEqual(0)
    sdk.time = stepTime
    sdk.position.z += frame.movement.velocity.z * sdk.time
    expect(sdk.position.z).toBeGreaterThanOrEqual(1)
  }
  expect(sdk.position.z).toBeLessThan(1.02)
  pilot.stop()
})

it('recovers a fast rebound when the engine held the previous command past the rail', () => {
  const pilot = createMotionController({
    camera: false,
    sweep: createArenaSweep(0.5, [{ a: { x: -5, z: 6.5 }, b: { x: 5, z: 6.5 }, bounce: 1 }]),
    tune: { friction: 0, drag: 0, maxSpeed: 48 }
  })
  const stepTime = 1 / 60
  sdk.info = { stepTime }
  sdk.time = stepTime
  pilot.impulse({ x: 0, y: 0, z: 48 })
  const launch = pilot.update(stepTime, {})!
  sdk.time = 19 / 120
  sdk.position.z += launch.movement.velocity.z * sdk.time
  expect(sdk.position.z).toBeGreaterThan(6.5)
  const hit = pilot.update(sdk.time, {})!
  expect(hit.contacts.map(c => c.kind)).toEqual(['impact'])
  expect(hit.movement.velocity.z).toBeLessThan(0)
  sdk.time = stepTime
  sdk.position.z += hit.movement.velocity.z * stepTime
  const next = pilot.update(stepTime, {})!
  expect(next.velocity.z).toBeCloseTo(-48)
  expect(next.position.z).toBeCloseTo(2.8)
  sdk.position.z = 30
  const placed = pilot.update(stepTime, {})!
  expect(placed.position.z).toBe(30)
  expect(placed.velocity.z).toBe(0)
  pilot.stop()
})

it('keeps a custom solver in sync with the avatar across missed frames and reset', () => {
  const pilot = createMotionController({
    camera: false,
    integrate(body, _input, dt) {
      body.velocity.x = 5
      body.position.x += body.velocity.x * dt
    }
  })
  sdk.info = { stepTime: 1 / 60 }
  sdk.time = 1 / 60
  const first = pilot.update(sdk.time, {})!
  sdk.time = 0.1
  sdk.position.x = first.movement.velocity.x * sdk.time
  const late = pilot.update(sdk.time, {})!
  expect(late.position.x).toBeCloseTo(5 * (0.1 + 1 / 60))
  expect(late.movement.velocity.x).toBeCloseTo(5)
  pilot.reset()
  sdk.position.x = 24
  const restart = pilot.update(0.1, {})!
  expect(restart.position.x).toBeCloseTo(24 + 5 / 60)
  pilot.stop()
})
