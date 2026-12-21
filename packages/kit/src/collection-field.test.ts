import { describe, expect, it } from 'vitest'
import { collect, running, scatter } from '../prefabs/collection-field/scripts/pure/field'
import { configFromSeconds, lobbyState, podiumLine, roundState } from '../prefabs/game-flow/scripts/pure/flow'
import { boardRows } from '../prefabs/leaderboard/scripts/pure/board'

const center = { x: 9, y: 2, z: 5 }
const drops = [{ ...center, readyAt: 10 }]
const player = { player: 'player', feet: center }

describe('collection field', () => {
  it('stops at the exact deadline even before the flow update', () => {
    const flow = { phase: 'round', endsAtMs: 90000 }
    expect(running(flow, 89999)).toBe(true)
    expect(running(flow, 90000)).toBe(false)
    expect(running({ ...flow, phase: 'intermission' }, 89999)).toBe(false)
    expect(running(undefined, 0)).toBe(false)
    expect(running({ ...flow, endsAtMs: 0 }, 90001)).toBe(true)
  })

  it('allocates one point to the closest runner, then enforces the cooldown', () => {
    const other = { player: 'other', feet: { ...center, x: 9.5 } }
    const board = [{ player: 'other', score: 1 }, { player: 'player', score: 1 }]
    const compete = (now: number) => collect(drops, board, [other, player], now, 1, 1500, () => center)
    expect(compete(9)).toBeUndefined()
    const result = compete(10)!
    expect(result.leaderboard).toEqual([{ player: 'player', score: 2 }, board[0]])
    expect(result.collectibles[0].readyAt).toBe(1510)
    expect(drops[0].readyAt).toBe(10)
    expect(board[1].score).toBe(1)
    const again = (now: number) => collect(result.collectibles, result.leaderboard, [other], now, 1, 1500, () => center)
    expect(again(1509)).toBeUndefined()
    expect(again(1510)?.leaderboard.map(row => row.score)).toEqual([2, 2])
  })

  it('does not credit absent players, a different floor or a distant runner', () => {
    const runners = [null, { ...center, y: 6 }, { ...center, z: 7 }].map(feet => ({ player: 'a', feet }))
    expect(collect(drops, [], runners, 10, 1, 1000, () => center)).toBeUndefined()
  })

  it('feeds the same winner to Game Flow and Leaderboard after the lead changes', () => {
    const flow = roundState(lobbyState(), configFromSeconds(90, 3, 10, 1), 5000)
    const board = [{ player: 'Alex', score: 2 }, { player: 'Sam', score: 1 }]
    const sam = { player: 'Sam', feet: center }
    const result = collect([...drops, ...drops], board, [sam], 94999, 1, 500, () => center)!
    expect(running(flow, 94999)).toBe(true)
    expect(running(flow, 95000)).toBe(false)
    expect(boardRows(result.leaderboard, 'desc', 2)[0]).toMatchObject({ player: 'Sam', score: 3 })
    expect(podiumLine(result.leaderboard, 1)).toContain('1. Sam')
  })

  it('spreads the drops over the requested disk at the authored elevation', () => {
    for (const random of [0, 0.5, 0.99999]) {
      const points = Array.from({ length: 32 }, (_, i) => scatter(center, 14, 32, i, () => random))
      expect(new Set(points.map(p => JSON.stringify(p))).size).toBe(32)
      for (const p of points) {
        expect(p.y).toBe(center.y)
        expect(Math.hypot(p.x - center.x, p.z - center.z)).toBeLessThan(14.01)
      }
    }
  })
})
