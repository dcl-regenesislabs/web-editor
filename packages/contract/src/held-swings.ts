// One-handed swings for a sword, bat, axe or hammer. Each turns the hand about the shoulder, so the wrist
// keeps its angle through the cut. SDK metres from the feet, +X right.
export const SWING_HANDLE = { at: [.26, 1.2, .4], axis: [0, .94, .342], back: [1, 0, 0], radius: .02 }

const shoulder = [.17, 1.4, 0]
// Whole frames at 30 fps, so the baked clip and the contact sweep agree.
const frames = (...keys: [number, number][]) => keys.map(([frame, degrees]) => [frame / 30, degrees])
export const HELD_SWINGS = {
  slash: { axis: [1, 0, -.75], pivot: shoulder, keys: frames([0, 0], [3, -38], [7, 52], [9, 56], [19, 0]), contact: 5 / 30 },
  backhand: { axis: [1, 0, .75], pivot: shoulder, keys: frames([0, 0], [3, -34], [7, 50], [9, 54], [19, 0]), contact: 5 / 30 },
  chop: { axis: [1, 0, 0], pivot: shoulder, keys: frames([0, 0], [4, -48], [8, 48], [10, 52], [20, 0]), contact: 6 / 30 }
}
export type HeldSwing = keyof typeof HELD_SWINGS

const TWIST: Record<HeldSwing, number> = { slash: 16, backhand: -14, chop: 0 }
const grip = `f.grip(${JSON.stringify(SWING_HANDLE)})`
// Hips stay out of it: these play on the upper body over ordinary walking.
export const swingPoses = (name: HeldSwing) =>
  `stroke.poses((t,f)=>{const u=f.value/50;pose(t,{Spine:[6+5*u,${TWIST[name]}*u,0],Head:[-6-4*u,${-TWIST[name]}*u,0],...${grip}})})`

const still = { axis: [1, 0, 0], keys: [[0, 0], [2, 0]], contact: 1 }
export const GUARD_POSES = `const stroke=makeStroke(${JSON.stringify(still)});
stroke.poses((t,f)=>{const b=Math.sin(Math.PI*t)**2;pose(t,{Spine:[6+b,0,0],Head:[-6-b,0,0],...${grip}})})`
