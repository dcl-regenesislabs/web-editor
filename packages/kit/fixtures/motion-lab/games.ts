import { collideDisks, createArenaSweep, type Barrier } from '../../runtime-modules/pure/arena'
import { createFixedClock } from '../../runtime-modules/pure/fixedClock'
import { createGroupCamera } from '../../runtime-modules/pure/groupCamera'
import { createSurfaceMotion, type MotionFrame, type MotionInput, type MotionOptions } from '../../runtime-modules/pure/motion'
import { pickShoveTarget, shoveReady } from '../../runtime-modules/pure/shoveRules'
import type { Vec3 } from '../../runtime-modules/pure/worldTransform'

type Sim = ReturnType<typeof createSurfaceMotion>
type Score = { points: number; lost: boolean; last?: number }
interface Round {
  frame: MotionFrame
  input: MotionInput
  me: Sim
  other: Sim
  score: Score
}
interface Trial {
  name: string
  goal: string
  bot: (seconds: number) => MotionInput
  win: (round: Round) => boolean
  start?: Vec3
  rival?: Vec3
  rivalInput?: (seconds: number) => MotionInput
  markers?: Vec3[]
  barriers?: (seconds: number, points: number) => Barrier[]
  motion?: MotionOptions
}

const at = (x: number, z: number, y = 0) => ({ x, y, z })
const still = at(0, 0)
const stick = (x = 0, z = 1, jump = false) => ({ move: { x, z }, jump })
const forward = () => stick()
const push = (input: MotionInput) => !!input.brake
const press = (t: number) => ({ ...stick(0, 0), brake: t < 0.12 ? 1 : 0 })
const near = (p: Vec3, q: Vec3, radius = 0.65) => Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < radius
const wall = (a: Vec3, b: Vec3, material = 'rail'): Barrier => ({ a, b, material, bounce: 1 })
const lane = (half: number) => [-half, half].map(x => wall(at(x, -2), at(x, 10)))
const ice = { drag: 0, friction: 0 }
const straight = { tune: { ...ice, acceleration: 10, maxSpeed: 5 } }
const ledges = (_x: number, z: number) => z < 2 || z > 6 ? { height: 0 } : undefined
const hit = (frame: MotionFrame, name: string) => frame.contacts.some(c => c.material === name && c.kind === 'impact')

export const games: Trial[] = [
  {
    name: 'Breakwater', goal: 'Close in and shove your rival out of the ring with Space.',
    start: at(0, -3), rival: at(0, 0.2), rivalInput: () => stick(0, -0.15),
    bot: t => ({ ...stick(0, t < 0.4 ? 1 : 0), brake: t > 0.46 ? 1 : 0 }),
    motion: { surface: (x, z) => Math.hypot(x, z) < 4 ? { height: 0 } : undefined },
    win({ me, other, input, score, frame }) {
      const now = 1000 * frame.time
      if (push(input) && shoveReady(score.last, now)) {
        score.last = now
        const target = pickShoveTarget(frame.position, { x: 0, z: 1 }, [{ player: 'rival', position: other.body.position }])
        if (target) {
          other.impulse(at(target.push.x * 11, target.push.z * 11, 2))
          me.impulse(at(0, -0.8))
          score.points++
        }
      }
      return score.points > 0 && other.body.position.y < -1
    }
  },
  {
    name: 'Pulse table', goal: 'Launch with Space. Score three bumper hits before draining.',
    bot: press,
    barriers: () => [...lane(3.5), ...[at(0, 7), at(1.7, 4), at(-1.8, 2)].map((a, i) =>
      ({ a, radius: 0.6, material: 'bell' + i, kick: 12, bounce: 1 })), wall(at(-3.5, 10), at(3.5, 10))],
    motion: { tune: ice, force: () => at(0, -1) },
    win({ frame, me, input, score }) {
      if (push(input) && score.last === undefined) {
        me.impulse(at(0.56, 14))
        score.last = frame.time
      }
      for (const c of frame.contacts) if (c.material.startsWith('bell')) score.points++
      score.lost = frame.position.z < -1
      return score.points >= 3
    }
  },
  {
    name: 'Glass valley', goal: 'Roll down the bank and clear both gates in order.',
    start: at(0, 0, 2), markers: [at(0.8, 4, 1.2), at(-0.5, 9, 0.2)],
    motion: { surface: (x, z) => ({ height: 2 - 0.2 * z + 0.09 * x * x, dx: 0.18 * x, dz: -0.2 }), tune: ice },
    bot: t => stick(t < 0.42 ? 0.6 : t < 1.15 ? -0.6 : 0, 0.8),
    win({ frame, score }) {
      const { x, z } = frame.position
      if (!score.points && z > 4) {
        if (Math.abs(x - 0.8) > 0.7) score.lost = true
        else score.points++
      }
      return score.points === 1 && z >= 9 && Math.abs(x + 0.5) < 0.7 && frame.grounded
    }
  },
  {
    name: 'Dock hockey', goal: 'Send the puck between the posts with a body check.',
    rival: at(0, 3), markers: [at(-1.2, 9), at(1.2, 9)],
    barriers: () => lane(3), bot: forward, motion: straight,
    win({ me, other, score }) {
      if (collideDisks({ body: me.body, radius: 0.4, mass: 2 }, { body: other.body, radius: 0.4 }, 0.95) > 0) score.points++
      return score.points > 0 && other.body.position.z > 9 && Math.abs(other.body.position.x) < 1.2
    }
  },
  {
    name: 'Frost line', goal: 'Build speed, release, then brake on the circle with Space.',
    markers: [at(0, 7)], motion: straight,
    bot: t => ({ ...stick(0, t < 1 ? 1 : 0), brake: t > 1.44 ? 1 : 0 }),
    win: ({ frame }) => near(frame.position, at(0, 7), 0.42) && frame.speed < 0.05
  },
  {
    name: 'Last step', goal: 'Sprint to the brink and jump the broken bridge.',
    markers: [at(0, 7)], motion: { surface: ledges, tune: { ...straight.tune, jumpGrace: 0.09 } },
    bot: t => stick(0, 1, t > 0.7),
    win: ({ frame }) => frame.position.z > 6.8 && frame.grounded
  },
  {
    name: 'High tide', goal: 'Board the rising lift. Jump to the upper dock.',
    markers: [at(0, 6, 4)], motion: { ...straight, surface: (_x, z, t) => z < 2
      ? { height: 1.2 * t, rise: 1.2 } : z > 4 ? { height: 4 } : undefined },
    bot: t => stick(0, t > 1.94 ? 1 : 0, t > 2.45),
    win: ({ frame }) => frame.grounded && frame.position.z >= 5 && frame.position.y >= 4
  },
  {
    name: 'Sky springs', goal: 'Hit the launch pad and catch the floating star.',
    markers: [at(0, 3), at(0, 7, 3.2)], motion: straight, bot: forward,
    win({ frame, me, score }) {
      if (score.points === 0 && near(frame.position, at(0, 3), 0.25)) {
        me.impulse(at(0, 0, 8))
        score.points++
      }
      return score.points > 0 && near(frame.position, at(0, 7, 3.2))
    }
  },
  {
    name: 'Crossfire', goal: 'Dodge the crossing ball and reach the far line untouched.',
    markers: [at(0, 9)], bot: t => stick(0, t > 0.72 ? 1 : 0), motion: straight,
    barriers: t => [{ a: at(-5 + 4 * t, 5), velocity: at(4, 0), radius: 0.8, material: 'ball' }],
    win({ frame, score }) {
      score.lost = hit(frame, 'ball')
      return frame.position.z > 9
    }
  },
  {
    name: 'One cushion', goal: 'Bank a diagonal launch off the rail into the pocket.',
    markers: [at(0, 8)], barriers: () => lane(2.4), motion: { tune: ice }, bot: press,
    win({ frame, score, me, input }) {
      if (push(input) && !score.last) { me.impulse(at(4, 8)); score.last = frame.time }
      if (hit(frame, 'rail')) score.points++
      return score.points === 1 && near(frame.position, at(0, 8), 0.3)
    }
  },
  {
    name: 'Low sweep', goal: 'Jump a sliding bar and reach the safe zone.',
    markers: [at(0, 8)], motion: straight, bot: t => stick(0, 1, t > 0.63),
    barriers: t => [{ ...wall(at(-5, 7 - 2 * t), at(5, 7 - 2 * t), 'bar'), top: 0.65, velocity: at(0, -2) }],
    win({ frame, score }) {
      score.lost = hit(frame, 'bar')
      return frame.position.z > 8 && frame.grounded
    }
  },
  {
    name: 'Bend runner', goal: 'Turn through a narrow elbow without touching the outside.',
    markers: [at(0, 4), at(5, 4)], bot: t => ({ target: t < 1 ? at(0, 4) : at(4, 0) }),
    motion: { surface: (x, z) => Math.abs(x) < 0.9 && z < 4.9 || Math.abs(z - 4) < 0.9 && x >= 0
      ? { height: 0 } : undefined },
    win: ({ frame }) => frame.grounded && near(frame.position, at(5, 4))
  },
  {
    name: 'Trade winds', goal: 'Lean into the crosswind and sail through the gate.',
    markers: [at(0, 9)], motion: { tune: { ...ice, acceleration: 10 }, force: () => at(4, 0) },
    bot: () => stick(-0.4, 0.9),
    win: ({ frame }) => near(frame.position, at(0, 9), 0.45)
  },
  {
    name: 'Slack line', goal: 'Build a swing. Release with Space to land across the ravine.',
    start: at(-4, 0, 4), markers: [at(6, 0)],
    motion: {
      surface: x => x > 4 ? { height: 0 } : undefined,
      integrate(body, input, dt) {
        const p = body.position, v = body.velocity
        v.y -= 9.81 * dt
        p.x += v.x * dt
        p.y += v.y * dt
        if (!push(input)) {
          const r = Math.hypot(p.x, p.y - 7)
          const nx = p.x / r, ny = (p.y - 7) / r
          const outward = nx * v.x + ny * v.y
          p.x = nx * 5
          p.y = 7 + ny * 5
          v.x -= outward * nx
          v.y -= outward * ny
        }
        if (p.x > 4 && p.y <= 0) { p.y = 0; body.grounded = true; v.y = 0 }
      }
    },
    bot: t => ({ brake: t >= 1.32 ? 1 : 0 }),
    win: ({ frame }) => frame.grounded && frame.position.x > 4
  },
  {
    name: 'Soft docking', goal: 'Pulse the thrusters, reverse and dock with little residual speed.',
    start: at(0, 0, 2), markers: [at(0, 6, 2)],
    motion: { surface: () => undefined, tune: { ...ice, gravity: 0, airControl: 1, acceleration: 6 } },
    bot: t => stick(0, t < 1 ? 1 : t < 2 ? -1 : 0),
    win: ({ frame }) => near(frame.position, at(0, 6, 2), 0.2) && frame.speed < 0.15
  },
  {
    name: 'Gate crash', goal: 'Smash the glass at speed and get out through the opening.',
    markers: [at(0, 8)], bot: forward,
    barriers: (_t, points) => !points ? [wall(at(-3, 4), at(3, 4), 'glass')] : [],
    win({ frame, score, me }) {
      const glass = frame.contacts.find(c => c.material === 'glass')
      if (glass && glass.strength > 0.65) { score.points++; me.impulse(at(0, 6)) }
      return score.points === 1 && frame.position.z > 8
    }
  },
  {
    name: 'Switchback', goal: 'Carve a right turn through the flags on wheels.',
    markers: [at(0, 3), at(3, 7)], motion: { tune: { turnRadius: 4, grip: 22, turnRate: 160, maxSpeed: 6 } },
    bot: t => ({ drive: 1, turn: t > 0.91 && t < 1.87 ? 1 : 0 }),
    win({ frame, score }) {
      if (near(frame.position, at(0, 3))) score.points = 1
      return score.points === 1 && near(frame.position, at(3, 7), 1)
    }
  },
  {
    name: 'Sky relay', goal: 'Jump again just before landing and catch the high ring.',
    markers: [at(0, 6.5, 1.2)], motion: { tune: { ...straight.tune, jumpBuffer: 0.12, airControl: 0.75 } },
    bot: t => stick(0, 1, (t > 0.24 && t < 0.36) || (t > 1.18 && t < 1.21)),
    win({ frame, score }) {
      if (frame.contacts.some(c => c.kind === 'jump')) score.points++
      return score.points === 2 && near(frame.position, at(0, 6.5, 1.2), 0.45)
    }
  },
  {
    name: 'Intercept', goal: 'Tag the fleeing courier before it escapes.',
    rival: at(-3, 4), rivalInput: () => ({ target: at(3, 1) }), bot: () => stick(0.06),
    win({ frame, other, score }) {
      score.lost = other.body.position.x > 4
      return near(frame.position, other.body.position, 0.8)
    }
  },
  {
    name: 'Gravity well', goal: 'Thrust across the pull of a magnet into the side portal.',
    markers: [at(2, 5)], bot: () => stick(0.89, 0.4),
    motion: { tune: ice, force: b => at(-4 - b.position.x, 2 - 0.4 * b.position.z) },
    win: ({ frame }) => near(frame.position, at(2, 5))
  },
  {
    name: 'Ferry jump', goal: 'Carry the moving deck’s speed across the gap and stop on the pier.',
    markers: [at(5.8, 0)],
    motion: { tune: ice, surface: (x, _z, t) => x >= 5 ? { height: 0 }
      : t < 1 && Math.abs(x - 3 * t) < 1 ? { height: 0, carry: at(3, 0) } : undefined },
    bot: t => ({ jump: t > 0.78, target: still }),
    win: ({ frame }) => frame.grounded && near(frame.position, at(5.8, 0), 0.35) && frame.speed < 0.1
  },
  {
    name: 'Flipper shot', goal: 'Roll back onto the swinging flipper and launch up the lane.',
    start: at(2, 3), bot: t => stick(0, t < 0.5 ? -1 : 0),
    motion: { tune: { ...ice, acceleration: 10 } },
    barriers: t => {
      const angle = 2 * (Math.min(t, 0.8) - 0.6)
      return [{ ...wall(still, at(4 * Math.cos(angle), 4 * Math.sin(angle)), 'flipper'), spin: t < 0.8 ? 2 : 0 }]
    },
    win({ frame, score }) {
      if (hit(frame, 'flipper')) score.points++
      return score.points === 1 && frame.position.z > 7 && frame.velocity.z > 6
    }
  },
  {
    name: 'Pearl dive', goal: 'Dive below the buoy, take the pearl and float back to the surface.',
    start: at(0, 0, 2), markers: [at(0, 3, 0.8), at(0, 7, 2)],
    motion: {
      surface: () => undefined, tune: { ...ice, gravity: 0 },
      force: ({ position, velocity }, input) => at(0, 5 * (2 * (input.move?.z ?? 0) - velocity.z),
        12 * (2 - position.y) - 6 * velocity.y - 15 * (input.brake ?? 0))
    },
    bot: t => ({ ...stick(), brake: t < 1.8 ? 1 : 0 }),
    win({ frame, score }) {
      if (near(frame.position, at(0, 3, 0.8), 0.35)) score.points = 1
      return score.points === 1 && near(frame.position, at(0, 7, 2), 0.3)
    }
  },
  {
    name: 'Airlock', goal: 'Jump through the lunar hatch and land in normal gravity on the other side.',
    start: at(0, -1.5), markers: [at(0, 3, 2.75), at(0, 6)],
    motion: { tune: { ...ice, jumpSpeed: 3.6 }, force: ({ position }) => at(0, 0, position.z < 3 ? 9.81 - 1.62 : 0) },
    bot: t => ({ target: at(0, 3), jump: t > 0.6 }),
    win({ frame, score }) {
      if (near(frame.position, at(0, 3, 2.75), 0.35)) score.points = 1
      return score.points === 1 && frame.contacts.some(c => c.kind === 'land' && near(c.point, at(0, 6), 0.45))
    }
  }
]

export function play(trial: Trial) {
  const clock = createFixedClock()
  const score: Score = { points: 0, lost: false }
  const walls = trial.barriers
  const sweep = walls && createArenaSweep(0.4, t => walls(t, score.points))
  const me = createSurfaceMotion({ ...trial.motion, sweep })
  const other = createSurfaceMotion({ ...trial.motion, sweep })
  me.reset(trial.start ?? still)
  other.reset(trial.rival ?? still)
  const camera = createGroupCamera({ targets: () => trial.rival ? [other.body.position] : [] })
  let frame = me.sample(), won = false, hits = 0
  function advance(dt: number, control = trial.bot) {
    const tick = clock.advance(dt, seconds => {
      if (won || score.lost) return
      const input = control(me.body.time)
      me.step(seconds, input)
      if (trial.rival) {
        other.step(seconds, trial.rivalInput?.(other.body.time) ?? stick(0, 0))
        other.sample()
      }
      frame = me.sample()
      hits += frame.contacts.length
      won = trial.win({ frame, me, other, input, score })
      if (frame.time >= 8 || frame.position.y < -2) score.lost = true
      if (score.lost) won = false
    })
    const view = camera.update(frame, tick.elapsed)
    return { frame, view, score, hits, won, other: other.body, done: won || score.lost }
  }
  return { advance }
}
