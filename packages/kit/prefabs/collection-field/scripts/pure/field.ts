type Point = { x: number; y: number; z: number }
export type Drop = Point & { readyAt: number }
type Row = { player: string; score: number }
type Runner = { player: string; feet: Point | null }

export function running(flow: unknown, now: number): boolean {
  if (!flow || typeof flow !== 'object' || !('phase' in flow) || flow.phase !== 'round') return false
  return 'endsAtMs' in flow && typeof flow.endsAtMs === 'number' && (flow.endsAtMs === 0 || now < flow.endsAtMs)
}

export function scatter(center: Point, radius: number, count: number, i: number, random: () => number): Point {
  const angle = (i + 0.15 + random() * 0.7) * 2 * Math.PI / count
  const r = radius * Math.sqrt(0.08 + random() * 0.92)
  return {
    x: Math.round((center.x + r * Math.cos(angle)) * 100) / 100, y: center.y,
    z: Math.round((center.z + r * Math.sin(angle)) * 100) / 100
  }
}

export function collect(drops: Drop[], board: Row[], runners: Runner[], now: number, reach: number,
  delay: number, replacement: (i: number) => Point) {
  if (!runners.length) return
  const next = drops.slice()
  const scores = new Map(board.map(row => [row.player, row.score]))
  let changed = false
  for (let i = 0; i < drops.length; i++) {
    const drop = drops[i]
    if (now < drop.readyAt) continue
    let closest = Infinity
    let winner = ''
    for (const { player, feet } of runners) {
      if (!feet || Math.abs(feet.y - drop.y) > 2) continue
      const distance = (drop.x - feet.x) ** 2 + (drop.z - feet.z) ** 2
      if (distance <= reach * reach && distance < closest) {
        closest = distance
        winner = player
      }
    }
    if (!winner) continue
    scores.set(winner, (scores.get(winner) ?? 0) + 1)
    next[i] = { ...replacement(i), readyAt: now + delay }
    changed = true
  }
  if (!changed) return
  return {
    collectibles: next,
    leaderboard: Array.from(scores, ([player, score]) => ({ player, score })).sort((a, b) => b.score - a.score)
  }
}
