// The Spinning Coin's arithmetic, SDK-free so it is unit-tested
// (packages/ui/src/prefabs/builtin-game-kit.test.ts).

/** The spin angle after dt seconds, kept within [0, 360). */
export function nextSpin(degrees: number, degreesPerSecond: number, dt: number): number {
  const next = (degrees + degreesPerSecond * dt) % 360
  return next < 0 ? next + 360 : next
}

/** Seconds a collected coin stays away; a negative or non-number value means it comes back at once. */
export function respawnDelay(seconds: number): number {
  return Number.isFinite(seconds) && seconds > 0 ? seconds : 0
}
