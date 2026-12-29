import { describe, expect, it } from 'vitest'
import { makeCourse } from '../runtime-modules/pure/course'
import { createRng, rngRange, rngInt, rngPick } from '../runtime-modules/pure/rng'
import { ntpSample, combineSamples } from '../runtime-modules/pure/time-math'
import {
  remainingMs,
  isExpired,
  countdownRemainingMs,
  countdownWithMultiplier,
  settleExpired,
  periodId,
  dailyKey,
  weeklyKey,
  DAY_MS,
  WEEK_MS
} from '../runtime-modules/pure/countdown'
import {
  safeNumber,
  safeString,
  safeBoolean,
  safeStringArray,
  normalizeVersioned
} from '../runtime-modules/pure/normalize'
import { LivenessTracker } from '../runtime-modules/pure/liveness'
import { PendingMap } from '../runtime-modules/pure/pending'
import { Membership } from '../runtime-modules/pure/membership'
import { ZoneRegistry, zoneKey } from '../runtime-modules/pure/zoneRegistry'
import {
  CAMERA_FOV_DEG,
  DESKTOP_ASPECT,
  FOLLOW_FRAME_M,
  PHONE_ASPECT,
  TOP_DOWN_PITCH_DEG,
  aspectFor,
  cameraOnTop,
  cameraPose,
  cameraRotation,
  claimCamera,
  fitDistance,
  fitView,
  framingDistance,
  marginFor,
  pitchFor,
  playerInArea,
  releaseCamera,
  yawOf,
  type Box,
  type RigClaims
} from '../runtime-modules/pure/cameraRig'
import { rotateVec, type Quat, type Vec3 } from '../runtime-modules/pure/worldTransform'
import {
  THROW_MS,
  applyCarry,
  MAX_LOOSE_MINTED,
  clampThrow,
  flightPosition,
  freshCarry,
  giveCarry,
  heldItem,
  leaveCarry,
  parseCombines,
  parseKinds,
  parseTurns,
  readAction,
  readCarry,
  setStationKind,
  stationActivity,
  stationOffer,
  stationProgress,
  tickCarry,
  useHeld,
  type CarryAction,
  type CarryRules,
  type CarryState
} from '../runtime-modules/pure/carryRules'
import { CarryPrediction } from '../runtime-modules/pure/carryPrediction'
import { nearestCandidate, promptText, verbWith } from '../runtime-modules/pure/interactPick'
import {
  addToBag,
  bagPage,
  bagTotal,
  bagWindowLayout,
  countIn,
  kindLimit,
  normalLimits,
  readBag,
  readBags,
  removeFromBag,
  roomFor,
  type Bag
} from '../runtime-modules/pure/inventoryRules'
import { DCL_MODAL_SIZES } from '../runtime-modules/pure/dclModalLayout'
import {
  emptyLine,
  freshHarvest,
  gatherProgress,
  pickSwing,
  isEmpty,
  leaveHarvest,
  nodeRow,
  readHarvest,
  startGather,
  tickHarvest,
  waitText,
  type HarvestState,
  type NodeRule
} from '../runtime-modules/pure/harvestRules'
import {
  MAX_AMOUNT,
  MAX_CURRENCIES,
  addToWallet,
  balanceIn,
  canAffordIn,
  parsePrices,
  priceOf,
  readWallet,
  readWallets,
  startingWallet,
  takeFromWallet
} from '../runtime-modules/pure/walletRules'
import fs from 'node:fs'
import path from 'node:path'

describe('sample a course for both geometry and motion', () => {
  it('measures distance down a banked slope, keeping the wheels perpendicular to travel', () => {
    const road = makeCourse([[0, 6, 1, 30], [0, 0, 9, 30]])
    expect(road.length).toBeCloseTo(10)
    const p = road.at(5), q = road.at(5, 2)
    expect(p.y).toBeCloseTo(3)
    expect(p.grade).toBeCloseTo(0.6)
    expect(q.x).toBeCloseTo(Math.sqrt(3))
    expect(q.y).toBeCloseTo(2.2)
    expect(q.z).toBeCloseTo(4.4)
    expect(road.at(-4).z).toBe(1)
    expect(road.at(12).z).toBe(9)
  })

  it('distinguishes a crest and a right turn without a heading jump through south', () => {
    const road = makeCourse([[0, 1, 0], [4, 6, -20], [0, 1, -40]])
    const p = road.at(road.length / 2)
    expect(p.heading).toBeCloseTo(180)
    expect(p.bend).toBeGreaterThan(0)
    expect(p.grade).toBeCloseTo(0)
    expect(road.at(5).grade).toBeLessThan(0)
    expect(road.at(road.length - 5).grade).toBeGreaterThan(0)
    expect(road.at(road.length / 2 + 0.1).heading).toBeGreaterThan(180)
    expect(road.at(road.length / 2, 2).x).toBeCloseTo(2)
  })

  it('refuses a collapsed course before returning invalid positions', () => {
    expect(() => makeCourse([[1, 0, 1]])).toThrow(/two/)
    expect(() => makeCourse([[1, 0, 1], [1, 3, 1]])).toThrow(/separation/)
    expect(() => makeCourse([[1, 0, 1], [2, 2, 3], [1, 0, 1]])).toThrow(/turn/)
  })
})

describe('_runtime rng', () => {
  it('is deterministic per seed', () => {
    const a = createRng(1234)
    const b = createRng(1234)
    const c = createRng(4321)
    const seqA = [a(), a(), a(), a()]
    const seqB = [b(), b(), b(), b()]
    const seqC = [c(), c(), c(), c()]
    expect(seqA).toEqual(seqB)
    expect(seqA).not.toEqual(seqC)
  })

  it('stays in bounds', () => {
    const rng = createRng(7)
    for (let i = 0; i < 1000; i++) {
      const v = rng()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
      const r = rngRange(rng, 2, 5.5)
      expect(r).toBeGreaterThanOrEqual(2)
      expect(r).toBeLessThan(5.5)
      const n = rngInt(rng, 0, 3)
      expect([0, 1, 2]).toContain(n)
    }
  })

  it('picks only from the list', () => {
    const rng = createRng(42)
    const items = ['a', 'b', 'c']
    for (let i = 0; i < 100; i++) expect(items).toContain(rngPick(rng, items))
  })
})

describe('_runtime time-math', () => {
  it('computes offset and rtt from the four timestamps', () => {
    // client clock 1000ms behind server, 40ms each way, 10ms server processing
    const t1 = 10_000
    const t2 = 10_000 + 40 + 1000
    const t3 = t2 + 10
    const t4 = t1 + 40 + 10 + 40
    const s = ntpSample(t1, t2, t3, t4)
    expect(s.rtt).toBe(80)
    expect(s.offset).toBe(1000)
  })

  it('drops best and worst samples before averaging', () => {
    const samples = [
      { offset: 1000, rtt: 50 },
      { offset: 1002, rtt: 60 },
      { offset: 998, rtt: 55 },
      { offset: 5000, rtt: 900 }, // congested outlier — dropped as worst rtt
      { offset: -400, rtt: 5 } // impossible fast path — dropped as best rtt
    ]
    const offset = combineSamples(samples)
    expect(offset).toBeCloseTo((1000 + 1002 + 998) / 3, 5)
  })

  it('handles small sample sets without slicing to nothing', () => {
    expect(combineSamples([])).toBe(0)
    expect(combineSamples([{ offset: 10, rtt: 1 }])).toBe(10)
    expect(
      combineSamples([
        { offset: 10, rtt: 1 },
        { offset: 20, rtt: 2 }
      ])
    ).toBe(15)
  })
})

describe('_runtime countdown', () => {
  it('deadline helpers clamp at zero', () => {
    expect(remainingMs(1000, 400)).toBe(600)
    expect(remainingMs(1000, 1500)).toBe(0)
    expect(isExpired(1000, 999)).toBe(false)
    expect(isExpired(1000, 1000)).toBe(true)
  })

  it('derives drift-free countdowns and survives speed changes', () => {
    const start = { changedAtMs: 0, remainingAtChangeMs: 10_000, multiplier: 1 }
    expect(countdownRemainingMs(start, 4000)).toBe(6000)
    // frenzy: at t=4000 switch to 2x speed — remaining is preserved at the switch
    const frenzy = countdownWithMultiplier(start, 4000, 2)
    expect(frenzy).toEqual({ changedAtMs: 4000, remainingAtChangeMs: 6000, multiplier: 2 })
    expect(countdownRemainingMs(frenzy, 5000)).toBe(4000)
    expect(countdownRemainingMs(frenzy, 8000)).toBe(0)
  })

  it('settles items that expired while the server slept', () => {
    const items = [
      { name: 'past', endsAt: 100 },
      { name: 'future', endsAt: 10_000 },
      { name: 'also-past', endsAt: 500 }
    ]
    const settled: string[] = []
    const count = settleExpired(items, (i) => i.endsAt, 1000, (i) => settled.push(i.name))
    expect(count).toBe(2)
    expect(settled).toEqual(['past', 'also-past'])
  })

  it('rolls period keys over at exact boundaries', () => {
    expect(periodId(DAY_MS - 1, DAY_MS)).toBe(0)
    expect(periodId(DAY_MS, DAY_MS)).toBe(1)
    expect(dailyKey('board', DAY_MS * 3 + 5)).toBe('board:daily:3')
    expect(weeklyKey('board', WEEK_MS * 2)).toBe('board:weekly:2')
  })
})

describe('_runtime normalize', () => {
  it('repairs primitives', () => {
    expect(safeNumber(5, 0)).toBe(5)
    expect(safeNumber(NaN, 0)).toBe(0)
    expect(safeNumber('5', 0)).toBe(0)
    expect(safeString('x', 'd')).toBe('x')
    expect(safeString(5, 'd')).toBe('d')
    expect(safeBoolean(true, false)).toBe(true)
    expect(safeBoolean('true', false)).toBe(false)
    expect(safeStringArray(['a', 1, 'b', null])).toEqual(['a', 'b'])
    expect(safeStringArray('nope')).toEqual([])
  })

  it('gates on schema version and repairs field by field', () => {
    type S = { schemaVersion: number; gold: number; name: string }
    const defaults = (): S => ({ schemaVersion: 2, gold: 0, name: 'anon' })
    const repair = (v: Partial<S>, d: S): S => ({
      schemaVersion: d.schemaVersion,
      gold: safeNumber(v.gold, d.gold),
      name: safeString(v.name, d.name)
    })
    expect(normalizeVersioned(null, 2, defaults, repair)).toEqual(defaults())
    expect(normalizeVersioned({ schemaVersion: 1, gold: 99 }, 2, defaults, repair)).toEqual(defaults())
    expect(normalizeVersioned({ schemaVersion: 2, gold: 99, name: 3 }, 2, defaults, repair)).toEqual({
      schemaVersion: 2,
      gold: 99,
      name: 'anon'
    })
  })
})

describe('_runtime membership', () => {
  it('fires every entry under "every time"', () => {
    const m = new Membership<number>()
    expect(m.touch(1, 'every time')).toBe(true)
    expect(m.touch(1, 'every time')).toBe(false) // already inside
    m.drop(1)
    expect(m.tick(1, 0)).toEqual([1])
    expect(m.touch(1, 'every time')).toBe(true) // came back
  })

  it('fires once per player, and once ever, across re-entries', () => {
    const perPlayer = new Membership<number>()
    expect(perPlayer.touch(1, 'once per player')).toBe(true)
    expect(perPlayer.touch(2, 'once per player')).toBe(true)
    perPlayer.drop(1)
    perPlayer.tick(1, 0)
    expect(perPlayer.touch(1, 'once per player')).toBe(false)

    const onceEver = new Membership<number>()
    expect(onceEver.touch(1, 'once ever')).toBe(true)
    expect(onceEver.touch(2, 'once ever')).toBe(false)
    onceEver.drop(1)
    onceEver.tick(1, 0)
    expect(onceEver.touch(1, 'once ever')).toBe(false)
  })

  it('suppressed entries still count as occupancy', () => {
    const m = new Membership<number>()
    m.touch(1, 'once ever')
    m.touch(2, 'once ever') // no event, but player 2 IS in the zone
    expect(m.list()).toEqual([1, 2])
    expect(m.has(2)).toBe(true)
  })

  it('holds a member through the cooldown and cancels the exit if they come back', () => {
    const m = new Membership<number>()
    m.touch(1, 'every time')
    m.drop(1)
    expect(m.tick(0.1, 0.3)).toEqual([])
    expect(m.has(1)).toBe(true) // still occupancy while straddling the boundary
    expect(m.touch(1, 'every time')).toBe(false) // no re-entry event
    expect(m.tick(0.5, 0.3)).toEqual([]) // grace was cancelled, not merely reset
    m.drop(1)
    expect(m.tick(0.2, 0.3)).toEqual([])
    expect(m.tick(0.1, 0.3)).toEqual([1])
    expect(m.size).toBe(0)
  })

  it('re-asserts membership from STAY without re-firing, and re-fires after expiry', () => {
    // TriggerAreaResult is capped at 100 and trimmed from the front: the ENTER
    // can be evicted, so STAY is the first thing the scene sees.
    const m = new Membership<number>()
    expect(m.touch(7, 'every time')).toBe(true) // arrived via STAY
    expect(m.touch(7, 'every time')).toBe(false) // further STAY heartbeats
    expect(m.touch(7, 'every time')).toBe(false)
    m.drop(7)
    expect(m.tick(0.016, 0)).toEqual([7])
    expect(m.touch(7, 'every time')).toBe(true)
  })

  it('reset forgets the once-per-player history', () => {
    const m = new Membership<string>()
    m.touch('a', 'once per player')
    m.reset()
    expect(m.size).toBe(0)
    expect(m.touch('a', 'once per player')).toBe(true)
  })
})

describe('_runtime zone registry', () => {
  const stub = <T>(items: T[]) => () => items

  it('matches names ignoring case and surrounding space, keeping the creator spelling', () => {
    const r = new ZoneRegistry<number>()
    r.publish(' Front Hall ', 10, stub([1]))
    expect(zoneKey('  FRONT hall ')).toBe('front hall')
    expect(r.contains('front hall', 1)).toBe(true)
    expect(r.contains('FRONT HALL', 1)).toBe(true)
    expect(r.occupants('front  hall')).toEqual([]) // inner spacing is still a different name
    expect(r.names()).toEqual(['Front Hall'])
    expect(r.displayName('front hall')).toBe('Front Hall')
  })

  it('unions and dedupes occupancy across areas sharing a name', () => {
    const r = new ZoneRegistry<number>()
    r.publish('Arena', 10, stub([1, 2]))
    r.publish('arena', 11, stub([2, 3]))
    expect(r.occupants('Arena')).toEqual([1, 2, 3])
    expect(r.names()).toEqual(['arena']) // last publish owns the spelling
    r.unpublish(11)
    expect(r.occupants('Arena')).toEqual([1, 2])
    r.unpublish(10)
    expect(r.names()).toEqual([])
  })

  it('replays current occupancy to a late subscriber as enter events', () => {
    const r = new ZoneRegistry<number>()
    r.publish('Front Hall', 10, stub([1, 2]))
    const seen: string[] = []
    r.subscribe('front hall', 'enter', (kind, who, zoneEntity) => seen.push(`${kind}:${who}:${zoneEntity}`))
    expect(seen).toEqual(['enter:1:10', 'enter:2:10'])
    r.emit('FRONT HALL', 'enter', 3, 10)
    expect(seen).toEqual(['enter:1:10', 'enter:2:10', 'enter:3:10'])
  })

  it('does not replay to exit-only subscribers, and routes by kind', () => {
    const r = new ZoneRegistry<number>()
    r.publish('Front Hall', 10, stub([1]))
    const exits: number[] = []
    const any: string[] = []
    r.subscribe('Front Hall', 'exit', (_kind, who) => exits.push(who))
    r.subscribe('Front Hall', 'any', (kind) => any.push(kind))
    expect(exits).toEqual([])
    expect(any).toEqual(['enter']) // 'any' still gets the replay
    r.emit('Front Hall', 'exit', 1, 10)
    expect(exits).toEqual([1])
    expect(any).toEqual(['enter', 'exit'])
  })

  it('subscribes before the zone exists and stops on unsubscribe', () => {
    const r = new ZoneRegistry<number>()
    const seen: number[] = []
    const off = r.subscribe('Not Yet', 'enter', (_kind, who) => seen.push(who))
    r.publish('not yet', 10, stub([]))
    r.emit('Not Yet', 'enter', 1, 10)
    off()
    r.emit('Not Yet', 'enter', 2, 10)
    expect(seen).toEqual([1])
  })

  it('ignores a blank name rather than publishing an unaddressable zone', () => {
    const r = new ZoneRegistry<number>()
    r.publish('   ', 10, stub([1]))
    expect(r.names()).toEqual([])
    expect(r.occupants('')).toEqual([])
  })
})

describe('runtime-modules distribution', () => {
  // The Gold Mine is an export with its prefabs already placed, so it does carry their runtime
  // copies, in src/scripts/runtime/ where the editor puts them; scripts/sync-mining-template.test.mjs
  // holds those to their masters.
  it('the starters ship zero runtime code — the shared copy is vendored on first import', () => {
    for (const t of ['blank', 'starter']) {
      const dir = path.resolve(__dirname, `../templates/${t}/src/_runtime`)
      expect(fs.existsSync(dir)).toBe(false)
    }
  })

  // without a composite the inspector writes a one-parcel "Test Scene" that can land back on scene.json
  it('templates ship a composite whose scene metadata matches scene.json', () => {
    for (const t of ['blank', 'starter', 'mining']) {
      const dir = path.resolve(__dirname, `../templates/${t}`)
      const scene = JSON.parse(fs.readFileSync(path.join(dir, 'scene.json'), 'utf8'))
      const composite = JSON.parse(fs.readFileSync(path.join(dir, 'assets/scene/main.composite'), 'utf8'))
      const meta = composite.components.find((c: { name: string }) => c.name.startsWith('inspector::SceneMetadata')).data['0'].json
      expect(meta.name).toBe(scene.display.title)
      expect(meta.layout.parcels.map((p: { x: number; y: number }) => `${p.x},${p.y}`)).toEqual(scene.scene.parcels)
      expect(`${meta.layout.base.x},${meta.layout.base.y}`).toBe(scene.scene.base)
    }
  })

  it('master modules never re-introduce a barrel export', () => {
    const dir = path.resolve(__dirname, '../runtime-modules')
    expect(fs.existsSync(path.join(dir, 'index.ts'))).toBe(false)
  })
})

describe('_runtime liveness', () => {
  it('is connecting until a change is observed — a stale snapshot value is not life', () => {
    const t = new LivenessTracker(6000)
    expect(t.state(0)).toBe('connecting')
    t.observe(12345, 0) // first sighting of a (possibly stale) value
    expect(t.state(100)).toBe('alive')
    // the value never changes again: a snapshot from a dead server
    t.observe(12345, 7000)
    expect(t.state(7000)).toBe('lost')
  })

  it('recovers when the value changes again', () => {
    const t = new LivenessTracker(6000)
    t.observe(1, 0)
    t.observe(1, 10_000)
    expect(t.state(10_000)).toBe('lost')
    t.observe(2, 11_000) // server woke up
    expect(t.state(11_000)).toBe('alive')
  })

  it('reports first-life exactly once', () => {
    const t = new LivenessTracker(6000)
    expect(t.everAlive()).toBe(false)
    t.observe(null, 0)
    expect(t.everAlive()).toBe(false)
    t.observe(7, 100)
    expect(t.everAlive()).toBe(true)
  })
})

describe('_runtime rpc pending', () => {
  it('settles and fails by id, exactly once', () => {
    const p = new PendingMap<string>()
    const got: string[] = []
    p.add('a', { resolve: (v) => got.push(v), reject: () => got.push('err'), sentAtMs: 0, retriesLeft: 0 })
    expect(p.settle('a', 'ok')).toBe(true)
    expect(p.settle('a', 'again')).toBe(false)
    expect(got).toEqual(['ok'])
    expect(p.size).toBe(0)
  })

  it('retries on timeout, then fails when the budget is spent', () => {
    const p = new PendingMap<string>()
    let error: Error | null = null
    p.add('x', { resolve: () => {}, reject: (e) => (error = e), sentAtMs: 0, retriesLeft: 2 })
    expect(p.tick(1000, 4000)).toEqual([]) // not timed out yet
    expect(p.tick(4000, 4000)).toEqual(['x']) // retry 1, clock reset
    expect(p.tick(7999, 4000)).toEqual([]) // within the reset window
    expect(p.tick(8000, 4000)).toEqual(['x']) // retry 2
    expect(p.tick(12_000, 4000)).toEqual([]) // budget spent → failed
    expect(error).not.toBeNull()
    expect(p.size).toBe(0)
  })
})

describe('_runtime camera rig framing', () => {
  const DEG = Math.PI / 180

  // Project a world point into the camera's normalized screen: |x|, |y| <= 1 is on screen.
  function project(pose: { position: Vec3; rotation: Quat; fov?: number }, point: Vec3, aspect: number): { x: number; y: number; depth: number } {
    const inverse = { x: -pose.rotation.x, y: -pose.rotation.y, z: -pose.rotation.z, w: pose.rotation.w }
    const local = rotateVec(inverse, {
      x: point.x - pose.position.x,
      y: point.y - pose.position.y,
      z: point.z - pose.position.z
    })
    const tanV = Math.tan(((pose.fov ?? CAMERA_FOV_DEG) * DEG) / 2)
    return { x: local.x / (local.z * tanV * aspect), y: local.y / (local.z * tanV), depth: local.z }
  }

  function corners(center: Vec3, yaw: number, box: Box): Vec3[] {
    const out: Vec3[] = []
    for (const a of [-1, 1]) {
      for (const b of [-1, 1]) {
        for (const c of [-1, 1]) {
          const x = (a * box.width) / 2
          const z = (b * box.depth) / 2
          out.push({
            x: center.x + x * Math.cos(yaw) + z * Math.sin(yaw),
            y: center.y + (c * box.height) / 2,
            z: center.z - x * Math.sin(yaw) + z * Math.cos(yaw)
          })
        }
      }
    }
    return out
  }

  function worstEdge(center: Vec3, yaw: number, box: Box, pitch: number, aspect: number): number {
    const pose = cameraPose(center, yaw, pitch, fitDistance(box, pitch, aspect))
    let worst = 0
    for (const corner of corners(center, yaw, box)) {
      const screen = project(pose, corner, aspect)
      expect(screen.depth).toBeGreaterThan(0)
      worst = Math.max(worst, Math.abs(screen.x), Math.abs(screen.y))
    }
    return worst
  }

  it.each([DESKTOP_ASPECT, PHONE_ASPECT, 9 / 16])('frames the arena and a player outside it at aspect %s', aspect => {
    for (const yaw of [0, 37, -108]) {
      const court = corners({ x: 32, y: 1, z: 32 }, 0, { width: 8.5, height: .2, depth: 12.6 })
      const points = [...court, { x: 30, y: 0, z: 24.8 }, { x: 30, y: 2.15, z: 24.8 }]
      const pose = fitView(points, aspect, { yaw, pitch: 49, fov: 55, margin: 1.16 })
      const screen = points.map(p => project(pose, p, aspect))
      expect(Math.min(...screen.map(p => p.depth))).toBeGreaterThan(0)
      const x = screen.map(p => p.x), y = screen.map(p => p.y)
      const limit = 1 / 1.16
      for (const p of screen) expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThanOrEqual(limit + 1e-7)
      const span = (a: number[]) => Math.max(...a) - Math.min(...a)
      expect(Math.max(span(x), span(y))).toBeCloseTo(2 * limit, 6)
    }
  })

  it.each([PHONE_ASPECT, 9 / 16])('keeps the far goal below the objective and clear of the controls at aspect %s', aspect => {
    const points = [...corners({ x: 32, y: 1, z: 32 }, 0, { width: 8.5, height: .2, depth: 12.6 }),
      { x: 30, y: 0, z: 24.8 }, { x: 30, y: 2.15, z: 24.8 }]
    const insets = { top: .2, bottom: .06, left: .15, right: .08 }
    const view = fitView(points, aspect, { pitch: 49, fov: 55, margin: 1, insets })
    for (const point of points) {
      const p = project(view, point, aspect)
      expect((1 - p.y) / 2).toBeGreaterThanOrEqual(insets.top - 1e-6)
      expect((1 + p.y) / 2).toBeGreaterThanOrEqual(insets.bottom - 1e-6)
      expect((1 + p.x) / 2).toBeGreaterThanOrEqual(insets.left - 1e-6)
      expect((1 - p.x) / 2).toBeGreaterThanOrEqual(insets.right - 1e-6)
    }
  })

  it('keeps one fixed view when targets are reordered and rejects missing targets', () => {
    const targets = [{ x: -7, y: 3, z: 6 }, { x: 2, y: 4, z: 8 }, { x: 9, y: 2, z: -5 }]
    const view = fitView(targets, 0)
    const reversed = fitView(targets.reverse(), DESKTOP_ASPECT)
    for (const axis of ['x', 'y', 'z'] as const) expect(reversed.position[axis]).toBeCloseTo(view.position[axis], 7)
    expect(() => fitView([], 1)).toThrow(/target/)
    expect(() => fitView([{ x: NaN, y: 2, z: 3 }], 1)).toThrow(/finite/)
    expect(() => fitView(targets, 1, { insets: { top: .6, bottom: .4 } })).toThrow(/insets/)
  })

  it('looks straight-ish down for top-down and clamps the creator angle otherwise', () => {
    expect(pitchFor('top-down', 30)).toBe(TOP_DOWN_PITCH_DEG)
    expect(pitchFor('isometric', 55)).toBe(55)
    expect(pitchFor('follow', 2)).toBe(10)
    expect(pitchFor('isometric', 120)).toBe(TOP_DOWN_PITCH_DEG)
    expect(pitchFor('isometric', Number.NaN)).toBe(55)
  })

  it('reads the heading off a rotation, tilted or not', () => {
    expect(yawOf({ x: 0, y: 0, z: 0, w: 1 })).toBeCloseTo(0)
    expect(yawOf(cameraRotation(Math.PI / 2, 0))).toBeCloseTo(Math.PI / 2)
    expect(yawOf(cameraRotation(-2, 40))).toBeCloseTo(-2)
    // straight down: the heading survives through the up vector
    expect(yawOf(cameraRotation(1, 90))).toBeCloseTo(1)
  })

  it('points the camera at its target from the requested distance', () => {
    const target = { x: 8, y: 0, z: 8 }
    const pose = cameraPose(target, 0, 55, 20)
    const offset = { x: target.x - pose.position.x, y: target.y - pose.position.y, z: target.z - pose.position.z }
    expect(Math.hypot(offset.x, offset.y, offset.z)).toBeCloseTo(20)
    // above and behind (south of) the target, looking north and down
    expect(pose.position.y).toBeCloseTo(20 * Math.sin(55 * DEG))
    expect(pose.position.z).toBeCloseTo(8 - 20 * Math.cos(55 * DEG))
    const center = project(pose, target, DESKTOP_ASPECT)
    expect(center.x).toBeCloseTo(0)
    expect(center.y).toBeCloseTo(0)
  })

  // The fit is exact: every corner on screen, and at least one on the edge.
  for (const [label, aspect] of [
    ['desktop 16:9', DESKTOP_ASPECT],
    ['phone 1600x720', PHONE_ASPECT]
  ] as const) {
    it(`fits every corner of the area on a ${label} canvas, tightly`, () => {
      for (const pitch of [TOP_DOWN_PITCH_DEG, 55, 30]) {
        for (const box of [
          { width: 12, depth: 12, height: 4 },
          { width: 30, depth: 8, height: 3 },
          { width: 6, depth: 24, height: 2 }
        ]) {
          const worst = worstEdge({ x: 16, y: 1, z: 16 }, 0.7, box, pitch, aspect)
          expect(worst).toBeLessThanOrEqual(1 + 1e-9)
          expect(worst).toBeGreaterThan(0.999)
        }
      }
    })
  }

  it('needs less distance for a wide area on the wide phone canvas, and the same for a deep one', () => {
    const wide = { width: 30, depth: 6, height: 2 }
    expect(fitDistance(wide, 55, PHONE_ASPECT)).toBeLessThan(fitDistance(wide, 55, DESKTOP_ASPECT))
    const deep = { width: 4, depth: 30, height: 2 }
    expect(fitDistance(deep, 55, PHONE_ASPECT)).toBeCloseTo(fitDistance(deep, 55, DESKTOP_ASPECT))
  })

  it('never puts the camera inside or right on top of a tiny area', () => {
    expect(fitDistance({ width: 0, depth: 0, height: 0 }, 55, DESKTOP_ASPECT)).toBeGreaterThanOrEqual(2)
    const tall = { width: 1, depth: 1, height: 20 }
    const pose = cameraPose({ x: 0, y: 0, z: 0 }, 0, TOP_DOWN_PITCH_DEG, fitDistance(tall, TOP_DOWN_PITCH_DEG, DESKTOP_ASPECT))
    expect(pose.position.y).toBeGreaterThan(10)
  })

  it('uses the real canvas aspect, and the platform default without one', () => {
    expect(aspectFor({ width: 1600, height: 720 }, false)).toBeCloseTo(PHONE_ASPECT)
    expect(aspectFor({ width: 1000, height: 1000 }, true)).toBe(1)
    expect(aspectFor(null, true)).toBe(PHONE_ASPECT)
    expect(aspectFor({ width: 0, height: 0 }, false)).toBe(DESKTOP_ASPECT)
    expect(marginFor(true)).toBeGreaterThan(marginFor(false))
  })

  it('frames the area from its scale unless a distance or fitSize says otherwise', () => {
    const base = { mode: 'isometric' as const, distance: 0, fitSize: 0, area: { x: 12, y: 4, z: 12 }, pitchDeg: 55, aspect: DESKTOP_ASPECT, mobile: false }
    const fromScale = framingDistance(base)
    expect(fromScale).toBeCloseTo(fitDistance({ width: 12, depth: 12, height: 4 }, 55, DESKTOP_ASPECT, CAMERA_FOV_DEG, marginFor(false)))
    expect(framingDistance({ ...base, distance: 7 })).toBe(7)
    expect(framingDistance({ ...base, fitSize: 24 })).toBeGreaterThan(fromScale)
    // follow frames the player, not the rig's area
    const follow = framingDistance({ ...base, mode: 'follow', area: { x: 100, y: 4, z: 100 } })
    expect(follow).toBeCloseTo(fitDistance({ width: FOLLOW_FRAME_M, depth: FOLLOW_FRAME_M, height: 2 }, 55, DESKTOP_ASPECT, CAMERA_FOV_DEG, marginFor(false)))
    // a phone adds room for the touch buttons
    expect(framingDistance({ ...base, mobile: true, aspect: PHONE_ASPECT })).toBeGreaterThan(fitDistance({ width: 12, depth: 12, height: 4 }, 55, PHONE_ASPECT))
  })

  it('gives the screen to the rig entered last and falls back as rigs let go', () => {
    const claims: RigClaims<number> = { order: [], applied: null }
    expect(cameraOnTop(claims)).toBeNull()
    claimCamera(claims, 1)
    claimCamera(claims, 2)
    claimCamera(claims, 1)
    expect(cameraOnTop(claims)).toBe(2)
    releaseCamera(claims, 2)
    expect(cameraOnTop(claims)).toBe(1)
    releaseCamera(claims, 1)
    expect(cameraOnTop(claims)).toBeNull()
  })

  it('knows a player stands in the area from the feet or the middle of the body', () => {
    const level: Quat = { x: 0, y: 0, z: 0, w: 1 }
    const kitchen = { position: { x: 16, y: 0, z: 16 }, rotation: level, scale: { x: 14, y: 4, z: 10 } }
    expect(playerInArea(kitchen, false, { x: 16, y: 0, z: 13 })).toBe(true)
    expect(playerInArea(kitchen, false, { x: 16, y: 0, z: 21.5 })).toBe(false)

    const turned = { ...kitchen, rotation: { x: 0, y: Math.sin(Math.PI / 4), z: 0, w: Math.cos(Math.PI / 4) } }
    expect(playerInArea(turned, false, { x: 16, y: 0, z: 22 })).toBe(true)
    expect(playerInArea(turned, false, { x: 22, y: 0, z: 16 })).toBe(false)

    const floor = { position: { x: 0, y: 0, z: 0 }, rotation: level, scale: { x: 4, y: 0.4, z: 4 } }
    expect(playerInArea(floor, false, { x: 1, y: 0, z: 1 })).toBe(true)
    const ledge = { position: { x: 0, y: 10, z: 0 }, rotation: level, scale: { x: 4, y: 1, z: 4 } }
    expect(playerInArea(ledge, false, { x: 0, y: 9.2, z: 0 })).toBe(true)
    expect(playerInArea(ledge, false, { x: 0, y: 7, z: 0 })).toBe(false)

    const ball = { position: { x: 0, y: 0, z: 0 }, rotation: level, scale: { x: 6, y: 6, z: 6 } }
    expect(playerInArea(ball, true, { x: 2.9, y: 0, z: 0 })).toBe(true)
    expect(playerInArea(ball, true, { x: 2.9, y: 0, z: 2.9 })).toBe(false)
    expect(playerInArea({ ...ball, scale: { x: 0, y: 6, z: 6 } }, true, { x: 0, y: 0, z: 0 })).toBe(false)
  })
})

describe('_runtime carry rules', () => {
  const rules: CarryRules = {
    sources: {
      ball: { kind: 'Ball', endless: false, returnMs: 5000 },
      'tomato crate': { kind: 'Tomato', endless: true, returnMs: 0 }
    },
    stations: {
      board: { mode: 'hold', accepts: [], recipes: parseTurns('Tomato > Chopped Tomato', 2000), combines: {} },
      stove: { mode: 'timed', accepts: parseKinds('Chopped Tomato, Soup'), recipes: parseTurns('Chopped Tomato > Soup, Soup > Burnt Soup', 4000), combines: {} },
      plate: { mode: 'counter', accepts: [], recipes: {}, combines: parseCombines('Bread + Chopped Tomato > Sandwich') }
    }
  }
  const apply = (state: CarryState, action: CarryAction, player = 'a', now = 0) => applyCarry(state, action, player, rules, now)
  const at = { x: 1, y: 0, z: 1 }

  it('gives a placed item one holder at a time', () => {
    const picked = apply(freshCarry(), { type: 'pick', item: 'ball' })
    expect(picked.accepted).toBe(true)
    expect(heldItem(picked.state, 'a')).toEqual({ item: 'ball', kind: 'Ball' })
    expect(apply(picked.state, { type: 'pick', item: 'ball' }, 'b')).toMatchObject({ accepted: false, message: 'Someone else has it' })
    expect(apply(picked.state, { type: 'pick', item: 'tomato crate' })).toMatchObject({ accepted: false, message: 'Your hands are full' })
  })

  it('mints a new item per pick from an endless source', () => {
    const first = apply(freshCarry(), { type: 'pick', item: 'tomato crate' }, 'a').state
    const second = apply(first, { type: 'pick', item: 'tomato crate' }, 'b').state
    expect(heldItem(second, 'a')).toEqual({ item: 'tomato crate#1', kind: 'Tomato' })
    expect(heldItem(second, 'b')).toEqual({ item: 'tomato crate#2', kind: 'Tomato' })
  })

  it('drops and throws what is held, and anyone can pick it up from the floor', () => {
    const held = apply(freshCarry(), { type: 'pick', item: 'ball' }).state
    expect(apply(freshCarry(), { type: 'drop', pos: at }).accepted).toBe(false)
    const dropped = apply(held, { type: 'drop', pos: at }).state
    expect(dropped.items.ball).toEqual({ kind: 'Ball', at: 'floor', pos: at })
    expect(heldItem(apply(dropped, { type: 'pick', item: 'ball' }, 'b').state, 'b')?.item).toBe('ball')
    const thrown = apply(held, { type: 'throw', from: { x: 0, y: 1, z: 0 }, to: { x: 4, y: 0, z: 0 } }, 'a', 1000).state.items.ball
    expect(flightPosition(thrown, 1000)).toEqual({ x: 0, y: 1, z: 0 })
    expect(flightPosition(thrown, 1000 + THROW_MS / 2)!.y).toBeGreaterThan(1)
    expect(flightPosition(thrown, 1000 + THROW_MS)).toEqual({ x: 4, y: 0, z: 0 })
    expect(clampThrow({ x: 0, y: 0, z: 0 }, { x: 30, y: 0, z: 0 }).x).toBe(8)
  })

  it('caps loose minted items, removing the oldest and never the one just dropped', () => {
    let state = apply(giveCarry(freshCarry(), 'b', 'Key').state, { type: 'drop', pos: at }, 'b').state
    state = apply(state, { type: 'pick', item: 'ball' }, 'c').state
    state = apply(state, { type: 'drop', pos: at }, 'c').state
    for (let i = 0; i < 100; i++) {
      state = apply(state, { type: 'pick', item: 'tomato crate' }).state
      state = apply(state, { type: 'drop', pos: at }).state
    }
    const loose = Object.keys(state.items).filter((id) => id.includes('#'))
    expect(loose).toHaveLength(MAX_LOOSE_MINTED)
    expect(loose).toContain('give#1') // someone else's item outlives a flood of another kind
    expect(loose).toContain('tomato crate#101')
    expect(loose).not.toContain('tomato crate#2')
    expect(state.items.ball).toBeDefined()
  })

  it('holds one item per station, takes only what it accepts and gives it back', () => {
    const tomato = apply(freshCarry(), { type: 'pick', item: 'tomato crate' }).state
    expect(apply(tomato, { type: 'put', station: 'stove' })).toMatchObject({ accepted: false, message: '{item} does not go here', kind: 'Tomato' })
    const onBoard = apply(tomato, { type: 'put', station: 'board' }).state
    expect(heldItem(onBoard, 'a')).toBeNull()
    expect(onBoard.stations.board.item).toBe('tomato crate#1')
    const other = apply(onBoard, { type: 'pick', item: 'tomato crate' }, 'b').state
    expect(apply(other, { type: 'put', station: 'board' }, 'b')).toMatchObject({ accepted: false, message: 'Something is already here' })
    expect(heldItem(apply(onBoard, { type: 'take', station: 'board' }, 'b').state, 'b')?.kind).toBe('Tomato')
  })

  // Offering nothing lets E fall through to the held item's Drop.
  it('offers a held item the reason a station refuses it, not nothing', () => {
    const tomato = apply(freshCarry(), { type: 'pick', item: 'tomato crate' }).state
    expect(stationOffer(tomato, rules, 'stove', 'a', 0)).toEqual({ type: 'refuse', message: '{item} does not go here', kind: 'Tomato' })
    expect(stationOffer(tomato, rules, 'board', 'a', 0)).toEqual({ type: 'put' })
    const onBoard = apply(tomato, { type: 'put', station: 'board' }).state
    expect(stationOffer(onBoard, rules, 'board', 'a', 0)).toEqual({ type: 'take', kind: 'Tomato' })
    expect(stationOffer(onBoard, rules, 'stove', 'a', 0)).toBeNull()
    const both = apply(onBoard, { type: 'pick', item: 'tomato crate' }).state
    expect(stationOffer(both, rules, 'board', 'a', 0)).toEqual({ type: 'refuse', message: 'Something is already here' })
  })

  it('turns an item only while someone holds work, and keeps the progress when they stop', () => {
    let state = apply(apply(freshCarry(), { type: 'pick', item: 'tomato crate' }).state, { type: 'put', station: 'board' }).state
    expect(apply(state, { type: 'work', station: 'stove', on: true }).accepted).toBe(false)
    state = apply(state, { type: 'work', station: 'board', on: true }, 'a', 1000).state
    expect(apply(state, { type: 'work', station: 'board', on: true }, 'b', 1100).message).toBe('Someone is already working here')
    expect(stationProgress(state.stations.board, 2000, 2000)).toBe(0.5)
    expect(stationActivity(state, rules, 'board', 2000)).toMatchObject({ kind: 'Tomato', output: 'Chopped Tomato', active: true, worker: 'a', progress: 0.5 })
    state = apply(state, { type: 'work', station: 'board', on: false }, 'a', 2000).state
    expect(stationProgress(state.stations.board, 2000, 9000)).toBe(0.5)
    expect(stationActivity(state, rules, 'board', 9000)).toMatchObject({ active: false, progress: 0.5 })
    state = apply(state, { type: 'work', station: 'board', on: true }, 'b', 3000).state
    const ticked = tickCarry(state, rules, 4000, () => true)
    expect(ticked.events).toEqual([{ type: 'done', item: 'tomato crate#1', kind: 'Chopped Tomato', was: 'Tomato', station: 'board', player: 'b' }])
    expect(ticked.state.stations.board).toEqual({ item: 'tomato crate#1', work: 0, since: undefined })
    expect(stationActivity(ticked.state, rules, 'board', 4000)).toMatchObject({ kind: 'Chopped Tomato', output: null, active: false })
    expect(stationActivity(freshCarry(), rules, 'board', 4000)).toBeNull()
  })

  it('stops a worker who walks away', () => {
    let state = apply(apply(freshCarry(), { type: 'pick', item: 'tomato crate' }).state, { type: 'put', station: 'board' }).state
    state = apply(state, { type: 'work', station: 'board', on: true }, 'a', 0).state
    const away = tickCarry(state, rules, 500, () => false)
    expect(away.state.stations.board).toEqual({ item: 'tomato crate#1', work: 500 })
    expect(away.events).toEqual([])
    expect(stationActivity(away.state, rules, 'board', 500)).toMatchObject({ active: false, progress: 0.25 })
  })

  it('cooks by itself on a timed station and keeps going into the next recipe', () => {
    let state = giveCarry(freshCarry(), 'a', 'Chopped Tomato').state
    state = apply(state, { type: 'put', station: 'stove' }, 'a', 0).state
    expect(tickCarry(state, rules, 3999, () => true).changed).toBe(false)
    const soup = tickCarry(state, rules, 4000, () => true).state
    expect(Object.values(soup.items)[0].kind).toBe('Soup')
    expect(soup.stations.stove.since).toBe(4000)
    expect(stationActivity(soup, rules, 'stove', 6000)).toMatchObject({ kind: 'Soup', output: 'Burnt Soup', mode: 'timed', active: true, progress: 0.5 })
    expect(Object.values(tickCarry(soup, rules, 8000, () => true).state.items)[0].kind).toBe('Burnt Soup')
  })

  it('combines two kinds on a station, in either order', () => {
    let state = giveCarry(freshCarry(), 'a', 'Chopped Tomato').state
    state = apply(state, { type: 'put', station: 'plate' }).state
    state = giveCarry(state, 'a', 'bread').state
    const combined = apply(state, { type: 'put', station: 'plate' })
    expect(combined.events[0]).toMatchObject({ type: 'combine', kind: 'Sandwich', was: 'Chopped Tomato' })
    expect(Object.keys(combined.state.items)).toHaveLength(1)
  })

  it('uses up a placed item until it comes back home, and ends a minted one', () => {
    const used = useHeld(apply(freshCarry(), { type: 'pick', item: 'ball' }).state, 'a', rules, 1000).state
    expect(used.items.ball).toEqual({ kind: 'Ball', at: 'gone', t: 1000 })
    expect(apply(used, { type: 'pick', item: 'ball' }, 'b').message).toBe('That is gone')
    expect(tickCarry(used, rules, 6000, () => true).state.items.ball).toBeUndefined()
    const minted = useHeld(giveCarry(freshCarry(), 'a', 'Key').state, 'a', rules, 0).state
    expect(minted.items).toEqual({})
  })

  it("lets the server set or clear a station, and drops a leaver's item where they were", () => {
    const set = setStationKind(freshCarry(), 'plate', 'Bread', rules, 0)
    expect(set.accepted).toBe(true)
    expect(setStationKind(set.state, 'plate', null, rules, 0).state.stations.plate).toEqual({ work: 0 })
    expect(setStationKind(freshCarry(), 'nowhere', 'Bread', rules, 0).accepted).toBe(false)
    const held = apply(freshCarry(), { type: 'pick', item: 'ball' }).state
    expect(leaveCarry(held, 'a', at, 0).items.ball).toEqual({ kind: 'Ball', at: 'floor', pos: at })
    expect(leaveCarry(held, 'a', null, 0).items.ball).toBeUndefined()
  })

  it('reads synced state and requests defensively', () => {
    const state = apply(freshCarry(), { type: 'pick', item: 'ball' }).state
    expect(readCarry(JSON.parse(JSON.stringify(state)))).toEqual(state)
    expect(readCarry({ items: { x: { kind: 'Ball', at: 'hand' }, y: { kind: 1, at: 'floor' } }, stations: { s: { item: 'x', work: -5 } } }))
      .toEqual({ items: {}, stations: { s: { work: 0 } }, n: 0 })
    expect(readCarry('nonsense')).toEqual(freshCarry())
    expect(readAction({ type: 'pick', item: 'ball' })).toEqual({ type: 'pick', item: 'ball' })
    expect(readAction({ type: 'drop', pos: { x: 1, y: 'up', z: 0 } })).toBeNull()
    expect(readAction({ type: 'work', station: 'board' })).toBeNull()
    expect(readAction({ type: 'take', station: 'board', extra: true })).toEqual({ type: 'take', station: 'board' })
  })
})

describe('_runtime carry prediction', () => {
  const rules: CarryRules = { sources: { ball: { kind: 'Ball', endless: false, returnMs: 0 } }, stations: {} }
  const make = () => new CarryPrediction(() => rules, () => 'a')

  it('shows a pick at once and drops it once the server agrees', () => {
    const prediction = make()
    prediction.reconcile(freshCarry(), 0)
    expect(prediction.predict({ type: 'pick', item: 'ball' }, 100).id).not.toBeNull()
    expect(heldItem(prediction.view(100)!, 'a')?.item).toBe('ball')
    prediction.reconcile(applyCarry(freshCarry(), { type: 'pick', item: 'ball' }, 'a', rules, 200).state, 300)
    expect(prediction.pendingCount).toBe(0)
    expect(heldItem(prediction.view(300)!, 'a')?.item).toBe('ball')
  })

  it('rolls a refused pick back, and lets a pending one expire', () => {
    const prediction = make()
    prediction.reconcile(freshCarry(), 0)
    const id = prediction.predict({ type: 'pick', item: 'ball' }, 0).id!
    expect(prediction.reject(id)).toBe(true)
    expect(heldItem(prediction.view(10)!, 'a')).toBeNull()
    prediction.predict({ type: 'pick', item: 'ball' }, 100)
    expect(heldItem(prediction.view(3200)!, 'a')).toBeNull()
  })

  it('keeps a chain of pending actions in order, and drops one someone else overtook', () => {
    const prediction = make()
    prediction.reconcile(freshCarry(), 0)
    prediction.predict({ type: 'pick', item: 'ball' }, 0)
    prediction.predict({ type: 'drop', pos: { x: 1, y: 0, z: 1 } }, 50)
    expect(prediction.view(60)!.items.ball.at).toBe('floor')
    expect(prediction.predict({ type: 'drop', pos: { x: 0, y: 0, z: 0 } }, 70).id).toBeNull()
    prediction.reconcile(applyCarry(freshCarry(), { type: 'pick', item: 'ball' }, 'b', rules, 80).state, 90)
    expect(prediction.pendingCount).toBe(0)
    expect(prediction.view(90)!.items.ball.who).toBe('b')
  })
})

describe('_runtime interact prompt', () => {
  const near = { position: { x: 1, y: 0, z: 0 }, range: 2, name: 'near' }
  const far = { position: { x: 5, y: 0, z: 0 }, range: 2, name: 'far' }
  const above = { position: { x: 0.5, y: 4, z: 0 }, range: 2, name: 'above' }

  it('points at the nearest candidate in range, across the floor only', () => {
    expect(nearestCandidate([far, near, above], { x: 0, y: 0, z: 0 })?.name).toBe('near')
    expect(nearestCandidate([far], { x: 0, y: 0, z: 0 })).toBeNull()
    expect(nearestCandidate([{ position: null, name: 'held' }], { x: 0, y: 0, z: 0 })).toBeNull()
    expect(nearestCandidate([near], null)).toBeNull()
  })

  it('keeps an available action usable beside a closer locked task', () => {
    const from = { x: 0, y: 0, z: 0 }
    const locked = { position: from, inactive: true, name: 'locked' }
    expect(nearestCandidate([locked, near], from)).toBe(near)
    expect(nearestCandidate([near, locked], from)).toBe(near)
    expect(nearestCandidate([far, locked], from)).toBe(locked)
  })

  it('names the key on desktop and only the verb on a phone', () => {
    const verbs = [{ verb: 'Take Tomato', button: 'primary' as const }, { verb: 'Chop Tomato', button: 'secondary' as const }]
    expect(promptText(verbs, false)).toBe('[E] Take Tomato   [F] Chop Tomato')
    expect(promptText(verbs, true)).toBe('Take Tomato · Chop Tomato')
    const refused = [{ verb: 'Tomato does not go here', button: 'primary' as const, note: true }, { verb: 'Throw Tomato', button: 'secondary' as const }]
    expect(promptText(refused, false)).toBe('Tomato does not go here   [F] Throw Tomato')
    expect(promptText(refused, true)).toBe('Tomato does not go here · Throw Tomato')
  })

  it('puts the kind where the language wants it', () => {
    expect(verbWith('Pick up', 'Tomato')).toBe('Pick up Tomato')
    expect(verbWith('Coger {item}', 'Tomate')).toBe('Coger Tomate')
    expect(verbWith('{item} aufheben', 'Ball')).toBe('Ball aufheben')
    expect(verbWith('Drop {item}', '')).toBe('Drop')
  })
})

describe('_runtime inventory rules', () => {
  const open = normalLimits(0, 0, '')
  const fill = (bag: Bag, ...kinds: string[]) => kinds.reduce((acc, kind) => addToBag(acc, kind, 1, open).bag, bag)

  it('counts each kind once, matched trimmed and case-insensitively, in the order it went in', () => {
    const bag = fill([], 'Wood', ' wood ', 'Stone', 'WOOD')
    expect(bag).toEqual([{ kind: 'Wood', count: 3 }, { kind: 'Stone', count: 1 }])
    expect(countIn(bag, 'wOOd')).toBe(3)
    expect(countIn(bag, 'Fish')).toBe(0)
    expect(bagTotal(bag)).toBe(4)
  })

  it('fits what the slots and the stack allow, and says how many went in', () => {
    const limits = normalLimits(2, 5, '')
    const two = fill([], 'Wood', 'Stone')
    expect(addToBag(two, 'Fish', 1, limits)).toEqual({ bag: two, added: 0 })
    expect(roomFor(two, 'Fish', limits)).toBe(0)
    expect(roomFor(two, 'Wood', limits)).toBe(4)
    const topped = addToBag(two, 'Wood', 10, limits)
    expect(topped.added).toBe(4)
    expect(countIn(topped.bag, 'Wood')).toBe(5)
    expect(addToBag(topped.bag, 'Wood', 1, limits).added).toBe(0)
    expect(roomFor([], 'Wood', open)).toBe(Infinity)
  })

  // readBag keeps 64 kinds from storage, so a bag never holds more: a 65th would be lost on the next visit unseen.
  it('holds at most as many kinds as storage keeps, also with no slots limit', () => {
    expect(kindLimit(open)).toBe(64)
    expect(kindLimit(normalLimits(8, 0, ''))).toBe(8)
    expect(kindLimit(normalLimits(500, 0, ''))).toBe(64)
    const full = Array.from({ length: 64 }, (_, i) => ({ kind: `Kind ${i}`, count: 1 }))
    expect(roomFor(full, 'Another', open)).toBe(0)
    expect(addToBag(full, 'Another', 1, open).added).toBe(0)
    expect(addToBag(full, 'Kind 3', 1, open).added).toBe(1)
  })

  // Scene UI does not scroll: every kind has to be on some page of the window.
  it('pages the window so every kind is reachable', () => {
    expect(bagPage(0, 4, 0)).toEqual({ page: 0, pages: 1, first: 0, shown: 0 })
    expect(bagPage(8, 4, 0)).toEqual({ page: 0, pages: 2, first: 0, shown: 4 })
    expect(bagPage(9, 4, 2)).toEqual({ page: 2, pages: 3, first: 8, shown: 1 })
    expect(bagPage(9, 4, 7)).toEqual({ page: 2, pages: 3, first: 8, shown: 1 })
    expect(bagPage(3, 4, 1)).toEqual({ page: 0, pages: 1, first: 0, shown: 3 })
    expect(bagPage(5, 4, -1).page).toBe(0)
  })

  // a full page, its arrows, the store button, the title and the close button stay inside the tallest modal
  it('fits a full page of the window inside the modal, on a phone and on desktop', () => {
    for (const phone of [true, false]) {
      const modal = DCL_MODAL_SIZES[phone ? 'phone' : 'desktop']
      const layout = bagWindowLayout(20, 0, phone, modal.button)
      expect(layout.shown).toBe(phone ? 3 : 8)
      expect(layout.pager).toBeGreaterThan(0)
      expect(2 * modal.pad + 60 + modal.section + layout.content).toBeLessThanOrEqual(modal.maxHeight)
    }
  })

  it('takes only the kinds it accepts', () => {
    const limits = normalLimits(0, 0, 'Wood; stone')
    expect(limits.accepts).toEqual(['wood', 'stone'])
    expect(addToBag([], 'Stone', 2, limits).added).toBe(2)
    expect(addToBag([], 'Fish', 1, limits).added).toBe(0)
    expect(roomFor([], 'Fish', limits)).toBe(0)
  })

  it('removes exactly that many or nothing, and frees the slot at zero', () => {
    const bag = addToBag([], 'Stone', 5, open).bag
    expect(removeFromBag(bag, 'stone', 6)).toBeNull()
    expect(removeFromBag(bag, 'Stone', 0)).toBeNull()
    expect(removeFromBag(bag, 'Stone', -2)).toBeNull()
    expect(removeFromBag(bag, 'Fish', 1)).toBeNull()
    expect(removeFromBag(bag, 'Stone', 2)).toEqual([{ kind: 'Stone', count: 3 }])
    expect(removeFromBag(bag, 'Stone', 5)).toEqual([])
    expect(bag).toEqual([{ kind: 'Stone', count: 5 }])
  })

  it('refuses counts that are not positive whole numbers', () => {
    expect(addToBag([], 'Wood', 0, open).added).toBe(0)
    expect(addToBag([], 'Wood', -3, open).added).toBe(0)
    expect(addToBag([], 'Wood', Number.NaN, open).added).toBe(0)
    expect(addToBag([], '  ', 1, open).added).toBe(0)
    expect(addToBag([], 'Wood', 2.9, open).added).toBe(2)
  })

  it('repairs a bag from storage or the wire', () => {
    expect(readBag([{ kind: 'Wood', count: 2.7 }, { kind: 'wood', count: 4 }, { kind: 'Stone', count: -1 }, { kind: 3, count: 1 }, null, { kind: ' Fish ', count: 1 }]))
      .toEqual([{ kind: 'Wood', count: 2 }, { kind: 'Fish', count: 1 }])
    expect(readBag({ Wood: 3 })).toEqual([])
    expect(readBag(undefined)).toEqual([])
    expect(readBags({ '0xABC': [{ kind: 'Wood', count: 1 }], '0xdef': 'nope' })).toEqual({ '0xabc': [{ kind: 'Wood', count: 1 }], '0xdef': [] })
    expect(readBags([1, 2])).toEqual({})
  })
})

describe('_runtime wallet rules', () => {
  it('keeps one balance per currency, matched trimmed and case-insensitively', () => {
    let wallet = addToWallet([], 'Coins', 10).wallet
    wallet = addToWallet(wallet, ' coins ', 5).wallet
    wallet = addToWallet(wallet, 'Gems', 2).wallet
    expect(wallet).toEqual([{ currency: 'Coins', amount: 15 }, { currency: 'Gems', amount: 2 }])
    expect(balanceIn(wallet, 'COINS')).toBe(15)
    expect(balanceIn(wallet, 'Tickets')).toBe(0)
  })

  it('spends exactly that much or nothing, and drops a currency at zero', () => {
    const wallet = startingWallet('Coins', 100)
    expect(takeFromWallet(wallet, 'Coins', 101)).toBeNull()
    expect(takeFromWallet(wallet, 'Gems', 1)).toBeNull()
    expect(takeFromWallet(wallet, 'Coins', 0)).toBeNull()
    expect(takeFromWallet(wallet, 'Coins', -5)).toBeNull()
    expect(takeFromWallet(wallet, 'coins', 40)).toEqual([{ currency: 'Coins', amount: 60 }])
    expect(takeFromWallet(wallet, 'Coins', 100)).toEqual([])
    expect(wallet).toEqual([{ currency: 'Coins', amount: 100 }])
  })

  it('answers whether a price is affordable, and a free price always is', () => {
    const wallet = startingWallet('Coins', 50)
    expect(canAffordIn(wallet, 'Coins', 50)).toBe(true)
    expect(canAffordIn(wallet, 'Coins', 51)).toBe(false)
    expect(canAffordIn([], 'Coins', 0)).toBe(true)
    expect(canAffordIn(wallet, 'Coins', -1)).toBe(false)
    expect(canAffordIn(wallet, 'Coins', Number.NaN)).toBe(false)
  })

  it('refuses amounts that are not positive whole numbers, and caps a balance', () => {
    expect(addToWallet([], 'Coins', 0).added).toBe(0)
    expect(addToWallet([], 'Coins', -3).added).toBe(0)
    expect(addToWallet([], 'Coins', Number.NaN).added).toBe(0)
    expect(addToWallet([], 'Coins', Infinity).added).toBe(0)
    expect(addToWallet([], '  ', 1).added).toBe(0)
    expect(addToWallet([], 'Coins', 2.9).added).toBe(2)
    const near = startingWallet('Coins', MAX_AMOUNT - 3)
    expect(addToWallet(near, 'Coins', 10)).toEqual({ wallet: [{ currency: 'Coins', amount: MAX_AMOUNT }], added: 3 })
    expect(addToWallet(startingWallet('Coins', MAX_AMOUNT), 'Coins', 1).added).toBe(0)
    expect(startingWallet('Coins', 0)).toEqual([])
  })

  it('holds at most as many currencies as storage keeps', () => {
    const full = Array.from({ length: MAX_CURRENCIES }, (_, i) => ({ currency: `C${i}`, amount: 1 }))
    expect(addToWallet(full, 'Another', 1).added).toBe(0)
    expect(addToWallet(full, 'C3', 1).added).toBe(1)
  })

  it('reads a price list, reporting what it cannot read', () => {
    const list = parsePrices('Gold Ore > 10, wood>2; Fish > 0\nGold ore > 99, Gem > 1.5, Stone, > 3, Junk > -1, Pearl > 1,, ')
    expect([...list.prices.values()]).toEqual([
      { kind: 'Gold Ore', price: 10 }, { kind: 'wood', price: 2 }, { kind: 'Pearl', price: 1 }
    ])
    // a 0 price would take what a player hands over for nothing: it is an error card, not a choice
    expect(list.bad).toEqual(['Fish > 0', 'Gem > 1.5', 'Stone', '> 3', 'Junk > -1'])
    expect(priceOf(list, ' GOLD ORE ')).toBe(10)
    expect(priceOf(list, 'Wood')).toBe(2)
    expect(priceOf(list, 'Iron')).toBeNull()
    expect(parsePrices('').prices.size).toBe(0)
  })

  it('repairs a wallet from storage or the wire', () => {
    expect(readWallet([{ currency: 'Coins', amount: 2.7 }, { currency: 'coins', amount: 4 }, { currency: 'Gems', amount: 0 }, { currency: 3, amount: 1 }, null, { currency: ' Gems ', amount: MAX_AMOUNT * 2 }]))
      .toEqual([{ currency: 'Coins', amount: 2 }, { currency: 'Gems', amount: MAX_AMOUNT }])
    expect(readWallet({ Coins: 3 })).toEqual([])
    expect(readWallet(undefined)).toEqual([])
    expect(readWallets({ '0xABC': [{ currency: 'Coins', amount: 1 }], '0xdef': 'nope' }))
      .toEqual({ '0xabc': [{ currency: 'Coins', amount: 1 }], '0xdef': [] })
    expect(readWallets([1, 2])).toEqual({})
  })
})

describe('_runtime harvest rules', () => {
  const rules: Record<string, NodeRule> = {
    tree: { kind: 'Wood', ms: 2000, uses: 2, respawnMs: 10000 },
    pond: { kind: 'Fish', ms: 0, uses: 0, respawnMs: 0 },
    rock: { kind: 'Stone', ms: 1000, uses: 1, respawnMs: 0 }
  }
  const always = () => true
  const handsFree = true
  const start = (state: HarvestState, id: string, player = 'a', now = 0) =>
    startGather(state, id, player, rules[id], now, handsFree)

  it('gives one gatherer at a time and refuses a full hand', () => {
    const started = start(freshHarvest(), 'tree')
    expect(started.accepted).toBe(true)
    expect(started.state.nodes.tree).toEqual({ left: 2, by: 'a', since: 0 })
    expect(start(started.state, 'tree', 'b')).toMatchObject({ accepted: false, message: 'Someone is already here' })
    expect(start(started.state, 'tree', 'a').state).toBe(started.state)
    expect(startGather(freshHarvest(), 'tree', 'a', rules.tree, 0, false)).toMatchObject({ accepted: false, message: 'Your hands are full' })
    expect(startGather(freshHarvest(), 'nowhere', 'a', undefined, 0, true).accepted).toBe(false)
  })

  // an upgrade's gatherer carries their own, shorter length; the bar and the hand-over both follow it
  it('times a faster gatherer by their own length', () => {
    const fast = startGather(freshHarvest(), 'tree', 'a', rules.tree, 0, true, 1000)
    expect(fast.state.nodes.tree).toEqual({ left: 2, by: 'a', since: 0, ms: 1000 })
    expect(gatherProgress(fast.state.nodes.tree, rules.tree, 500)).toBe(0.5)
    expect(readHarvest(JSON.parse(JSON.stringify(fast.state))).nodes.tree.ms).toBe(1000)
    const tick = tickHarvest(fast.state, rules, 1000, always, () => true)
    expect(tick.events.map((event) => event.type)).toEqual(['gather'])
    expect(tick.state.nodes.tree).toEqual({ left: 1 })
    expect(startGather(freshHarvest(), 'tree', 'a', rules.tree, 0, true, 2000).state.nodes.tree).toEqual({ left: 2, by: 'a', since: 0 })
  })

  // a faster gather swings faster, but never quicker than it goes: level 1 at 25% (1.25x) keeps the normal swing
  it('picks the swing that matches a gather\'s pace', () => {
    const fast = [{ speed: 1.5, src: 'm150' }, { speed: 2, src: 'm200' }, { speed: 2.5, src: 'm250' }]
    expect(pickSwing('m', fast, 1)).toEqual({ src: 'm', speed: 1 })
    expect(pickSwing('m', fast, 1.25)).toEqual({ src: 'm', speed: 1 })
    expect(pickSwing('m', fast, 1.5)).toEqual({ src: 'm150', speed: 1.5 })
    expect(pickSwing('m', fast, 2500 / 1667)).toEqual({ src: 'm150', speed: 1.5 })
    expect(pickSwing('m', fast, 4)).toEqual({ src: 'm250', speed: 2.5 })
    expect(pickSwing('m', [], 3)).toEqual({ src: 'm', speed: 1 })
  })

  it('gives one node at a time to a gatherer', () => {
    const atTree = start(freshHarvest(), 'tree').state
    expect(startGather(atTree, 'rock', 'a', rules.rock, 0, true)).toMatchObject({ accepted: false, message: 'You are already gathering' })
    expect(startGather(atTree, 'rock', 'b', rules.rock, 0, true).accepted).toBe(true)
  })

  it('hands the kind over once the time is up, then runs out and comes back', () => {
    const given: string[] = []
    const give = (player: string, kind: string) => { given.push(`${player}:${kind}`); return true }
    let state = start(freshHarvest(), 'tree').state
    expect(tickHarvest(state, rules, 1999, always, give).changed).toBe(false)
    let tick = tickHarvest(state, rules, 2000, always, give)
    expect(tick.events).toEqual([{ type: 'gather', node: 'tree', kind: 'Wood', player: 'a' }])
    state = tick.state
    expect(state.nodes.tree).toEqual({ left: 1 })
    state = start(state, 'tree', 'a', 3000).state
    tick = tickHarvest(state, rules, 5000, always, give)
    expect(tick.events.map((event) => event.type)).toEqual(['gather', 'empty'])
    state = tick.state
    expect(state.nodes.tree).toEqual({ left: 0, backAt: 15000 })
    expect(isEmpty(nodeRow(state, 'tree', rules.tree), rules.tree)).toBe(true)
    expect(start(state, 'tree', 'b', 6000)).toMatchObject({ accepted: false, message: 'Nothing left here yet' })
    tick = tickHarvest(state, rules, 15000, always, give)
    expect(tick.events).toEqual([{ type: 'back', node: 'tree', kind: 'Wood' }])
    expect(tick.state.nodes.tree).toEqual({ left: 2 })
    expect(given).toEqual(['a:Wood', 'a:Wood'])
  })

  it('stays empty until the next round when it has no respawn time', () => {
    let state = start(freshHarvest(), 'rock').state
    state = tickHarvest(state, rules, 1000, always, () => true).state
    expect(state.nodes.rock).toEqual({ left: 0 })
    expect(tickHarvest(state, rules, 10 ** 9, always, () => true).changed).toBe(false)
  })

  it('never runs out with no uses, and an instant node gives on the next step', () => {
    let state = start(freshHarvest(), 'pond').state
    const tick = tickHarvest(state, rules, 0, always, () => true)
    expect(tick.events).toEqual([{ type: 'gather', node: 'pond', kind: 'Fish', player: 'a' }])
    state = tick.state
    expect(state.nodes.pond).toEqual({ left: 0 })
    expect(isEmpty(nodeRow(state, 'pond', rules.pond), rules.pond)).toBe(false)
    expect(start(state, 'pond', 'b').accepted).toBe(true)
  })

  it('uses nothing when the gatherer walks away, leaves, or the hand filled meanwhile', () => {
    const started = start(freshHarvest(), 'tree').state
    expect(tickHarvest(started, rules, 500, () => false, () => true).state.nodes.tree).toEqual({ left: 2 })
    const refused = tickHarvest(started, rules, 2000, always, () => false)
    expect(refused.events).toEqual([])
    expect(refused.state.nodes.tree).toEqual({ left: 2 })
    expect(leaveHarvest(started, 'a').nodes.tree).toEqual({ left: 2 })
    expect(leaveHarvest(started, 'b')).toBe(started)
  })

  it('says when an empty node comes back, in the scene words', () => {
    expect(waitText(24000)).toBe('0:24')
    expect(waitText(24001)).toBe('0:25')
    expect(waitText(90000)).toBe('1:30')
    expect(waitText(-5)).toBe('0:00')
    const empty = { left: 0, backAt: 30000 }
    expect(emptyLine(empty, rules.tree, 6000, 'Back in {time}', 'Back next round')).toBe('Back in 0:24')
    expect(emptyLine(empty, rules.tree, 6000, 'Vuelve en', 'x')).toBe('Vuelve en 0:24')
    expect(emptyLine({ left: 0 }, rules.rock, 0, 'Back in {time}', 'Back next round')).toBe('Back next round')
    expect(emptyLine({ left: 1 }, rules.tree, 0, 'Back in {time}', 'Back next round')).toBeNull()
    expect(emptyLine({ left: 0 }, rules.pond, 0, 'Back in {time}', 'Back next round')).toBeNull()
  })

  it('reports progress and repairs what came off the wire', () => {
    const started = start(freshHarvest(), 'tree').state
    expect(gatherProgress(started.nodes.tree, rules.tree, 1000)).toBe(0.5)
    expect(gatherProgress(started.nodes.tree, rules.tree, 9000)).toBe(1)
    expect(gatherProgress(undefined, rules.tree, 1000)).toBe(0)
    expect(readHarvest({ nodes: { tree: { left: 1.7, by: 'a', since: 5 }, rock: { left: 'x' }, pond: { left: 0, by: 'a' } } }))
      .toEqual({ nodes: { tree: { left: 1, by: 'a', since: 5 }, pond: { left: 0 } } })
    expect(readHarvest(null)).toEqual(freshHarvest())
  })
})
