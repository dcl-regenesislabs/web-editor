// Tested poses for whatever a player holds. The hand pose and the object's placement read the same numbers.
// SDK metres from the feet, +X right, +Z forward. Bends were checked on the avatar rig, so change them with held-moves.test.ts.
type Triple = readonly number[]
interface Handle { at: Triple; axis: Triple; back: Triple }
interface Stroke { axis: Triple; pivot?: Triple; keys: readonly Triple[]; contact: number }
interface ToolMove {
  right: Handle
  left?: Handle
  /** Absent for a pose that only holds. */
  stroke?: Stroke
  /** Degrees the chest turns, and the stroke value that turns it fully. */
  twist?: number
  full?: number
  /** The object leaves the hand at contact. */
  release?: true
}

const RIGHT = [1, 0, 0]
const shoulder = [.17, 1.4, 0]
// Whole frames at 30 fps, so the baked clip and the contact sweep agree.
const frames = (...keys: [number, number][]) => keys.map(([frame, value]) => [frame / 30, value])

const sword = { at: [.26, 1.2, .4], axis: [0, .94, .342], back: RIGHT }
const thrust = { at: [.26, 1, .2], axis: [0, .707, .707], back: RIGHT }
const knife = { at: [.26, .95, .3], axis: [0, .514, .857], back: RIGHT }
const ball = { at: [.26, 1.2, .38], axis: [0, .958, .287], back: RIGHT }
const pistol = { at: [.2, 1.36, .46], axis: [0, 1, 0], back: RIGHT }
const heavy = {
  right: { at: [.139, 1.142, .426], axis: [.322, .77, .551], back: RIGHT },
  left: { at: [.1, 1.05, .36], axis: [.322, .77, .551], back: [-.81, -.077, .581] }
}
const heavyPivot = [.061, 1.388, .057]
const rifle = {
  right: { at: [.168, 1.17, .24], axis: [0, 1, 0], back: RIGHT },
  left: { at: [.168, 1.243, .4], axis: [0, 0, 1], back: [-.059, -.998, 0] }
}

export const TOOL_MOVES = {
  slash: { right: sword, twist: 16, stroke: { axis: [1, 0, -.75], pivot: shoulder, keys: frames([0, 0], [3, -38], [7, 52], [9, 56], [19, 0]), contact: 5 / 30 } },
  backhand: { right: sword, twist: -14, stroke: { axis: [1, 0, .75], pivot: shoulder, keys: frames([0, 0], [3, -34], [7, 50], [9, 54], [19, 0]), contact: 5 / 30 } },
  chop: { right: sword, stroke: { axis: [1, 0, 0], pivot: shoulder, keys: frames([0, 0], [4, -48], [8, 48], [10, 52], [20, 0]), contact: 6 / 30 } },
  stab: { right: thrust, full: .4, stroke: { axis: [0, .15, 1], keys: frames([0, 0], [3, -.06], [6, .2], [8, .2], [16, 0]), contact: 5 / 30 } },
  cut: { right: knife, stroke: { axis: [1, 0, 0], pivot: [.26, 1.15, 0], keys: frames([0, 0], [3, -16], [6, 4], [12, 0]), contact: 5 / 30 } },
  throw: { right: ball, twist: 14, release: true, stroke: { axis: [1, 0, 0], pivot: shoulder, keys: frames([0, 0], [6, -75], [10, 20], [13, 40], [22, 0]), contact: 8 / 30 } },
  heavySlash: { ...heavy, twist: 25, stroke: { axis: [.8, 0, -.6], pivot: heavyPivot, keys: frames([0, 0], [6, -40], [11, 32], [14, 36], [26, 0]), contact: 9 / 30 } },
  heavyChop: { ...heavy, stroke: { axis: [1, 0, 0], pivot: heavyPivot, keys: frames([0, 0], [6, -40], [11, 32], [14, 36], [26, 0]), contact: 9 / 30 } },
  shoot: { right: pistol, stroke: { axis: [1, 0, 0], pivot: shoulder, keys: frames([0, 0], [2, -7], [8, 0]), contact: 1 / 30 } },
  shootRifle: { ...rifle, stroke: { axis: [0, 0, 1], keys: frames([0, 0], [2, -.02], [7, 0]), contact: 1 / 30 } },
  hold: { right: sword },
  aim: { right: pistol },
  aimRifle: rifle
} satisfies Record<string, ToolMove>
export type ToolMoveName = keyof typeof TOOL_MOVES
export const toolMove = (name: ToolMoveName): ToolMove => TOOL_MOVES[name]
export const isToolMove = (name: unknown): name is ToolMoveName => typeof name === 'string' && Object.keys(TOOL_MOVES).includes(name)

export const HANDLE_RADIUS = .02
const still = { axis: RIGHT, keys: [[0, 0], [2, 0]], contact: 1 }

function gripPoses(name: ToolMoveName, radius: number, hold: boolean) {
  const { right, left, stroke, twist = 0, full = 50 }: ToolMove = TOOL_MOVES[name]
  const grips = [{ ...right, radius, hand: 'right' }, ...(left ? [{ ...left, radius, hand: 'left' }] : [])]
    .map(grip => `...f.grip(${JSON.stringify(grip)})`).join(',')
  // Hips stay out of it: these play on the upper body over ordinary walking.
  if (hold || !stroke) return `const stroke=makeStroke(${JSON.stringify(still)});\n` +
    `stroke.poses((t,f)=>{const b=Math.sin(Math.PI*t)**2;pose(t,{Spine:[6+b,0,0],Head:[-6-b,0,0],${grips}})})`
  return `const stroke=makeStroke(${JSON.stringify(stroke)});\n` +
    `stroke.poses((t,f)=>{const u=f.value/${full};pose(t,{Spine:[6+5*u,${twist}*u,0],Head:[-6-4*u,${-twist}*u,0],${grips}})})`
}
export const movePoses = (name: ToolMoveName, radius = HANDLE_RADIUS) => gripPoses(name, radius, false)
/** The looping pose between moves. */
export const guardPoses = (name: ToolMoveName, radius = HANDLE_RADIUS) => gripPoses(name, radius, true)

/** Where the supporting hand meets the tool, in the model's axes: +Y along the shaft, +X out of the right hand's back. */
export function supportPoint({ right, left }: ToolMove) {
  if (!left) return
  const cross = (a: Triple, b: Triple) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const unit = (v: Triple) => v.map(n => n / Math.hypot(...v))
  const y = unit(right.axis), z = unit(cross(right.back, y)), x = cross(y, z)
  const offset = left.at.map((n, i) => n - right.at[i])
  return [x, y, z].map(axis => +axis.reduce((sum, n, i) => sum + n * offset[i], 0).toFixed(3))
}

/** A box, crate or big ball between both palms. Its center rides at `at`. */
export const CARRY = { at: [0, 1.15, .37], width: .4, min: .25, max: .6 }
export function carryPoses(width: number) {
  const x = +(width / 2 + .016).toFixed(3), y = CARRY.at[1], z = +(CARRY.at[2] - .07).toFixed(3)
  const hands = `RightReach:{at:[${-x},${y},${z}],turn:[-90,90,0]},LeftReach:{at:[${x},${y},${z}],turn:[-90,-90,0]}`
  return `for(const t of [0,1,2]){const b=t===1?1:0;pose(t,{Spine:[2+b,0,0],Head:[-2-b,0,0],${hands}})}`
}

const pair = (grip: (side: number) => object) => [grip(-1), grip(1)]
/** Fixed gear the hands steer. The model reads the same grips from sceneDesign.controls. */
export const CONTROL_MOVES = {
  wheel: { axis: [0, 0, 1], pivot: [0, 1.198, .458], range: [-40, 40],
    grips: pair(s => ({ at: [s * .186, 1.198, .458], axis: [0, 1, 0], back: [s * .998, 0, .059], radius: .02 })) },
  handlebar: { axis: [0, 1, 0], pivot: [0, .975, .332], range: [-30, 30],
    grips: pair(s => ({ at: [s * .276, .975, .372], axis: [-s * .998, 0, .06], back: [s * .043, .691, .722], radius: .02 })) },
  lever: { axis: [1, 0, 0], pivot: [.178, .845, .456], range: [-20, 20],
    grips: [{ at: [.178, 1.245, .456], axis: [0, 1, 0], back: [.901, 0, .435], radius: .02 }] }
}
export const isControlMove = (name: unknown): name is keyof typeof CONTROL_MOVES => typeof name === 'string' && Object.keys(CONTROL_MOVES).includes(name)

/** One turn of the pedals with the hands on fixed bars. Crank center [0,.26,.08], arm .16, ankle .1 above the pedal. */
export const PEDAL = {
  cycle: ['LeftFoot', 'RightFoot'],
  code: `const bar=s=>({at:[s*.205,1.076,.518],axis:[-s,0,.002],back:[0,.914,.406],radius:.02});
for(let i=0;i<=30;i++){const a=2*Math.PI*i/30,foot=(x,p)=>({at:[x,.36+.16*Math.sin(p),.08+.16*Math.cos(p)]});
pose(i/30,{offset:[0,.01,-.12],Spine:[26,0,0],Head:[-18,0,0],LeftFootReach:foot(.1,-a),RightFootReach:foot(-.1,Math.PI-a),LeftGrip:bar(1),RightGrip:bar(-1)})}`
}
