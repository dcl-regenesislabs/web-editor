import { describe, expect, it } from 'vitest'
import { countdownText, dailyStatus, fillText, parseRewards, readDailyRecords, rewardFor, settleClaim, type ClaimSteps, type DailyRecord } from '../runtime-modules/pure/dailyRules'

const HOUR = 3_600_000
const REWARDS = [50, 75, 100]

describe('a Daily Reward', () => {
  it('reads its rewards, one a day, and reports what it cannot read', () => {
    expect(parseRewards('50 / 75 / 100 / 150 / 200')).toEqual({ rewards: [50, 75, 100, 150, 200], bad: [] })
    expect(parseRewards('50, 75')).toEqual({ rewards: [50, 75], bad: [] })
    expect(parseRewards(' 10 / ten / 0 / 2.5 / -3 / ')).toEqual({ rewards: [10], bad: ['ten', '0', '2.5', '-3'] })
    expect(parseRewards('')).toEqual({ rewards: [], bad: [] })
  })

  it('pays the day\'s reward, and the last one past the end', () => {
    expect([1, 2, 3, 4, 40].map((day) => rewardFor(REWARDS, day))).toEqual([50, 75, 100, 100, 100])
    expect(rewardFor([], 1)).toBe(0)
  })

  it('pays day 1 on a first claim', () => {
    expect(dailyStatus(undefined, 1000, 24, REWARDS)).toEqual({ ready: true, readyAt: 1000, day: 1, amount: 50 })
  })

  // claimed at t0: not again for 24 h; between 24 h and 48 h the streak goes on; after 48 h it starts over
  it('waits a period, keeps the streak for one more, then starts over', () => {
    const record: DailyRecord = { at: 0, streak: 2 }
    expect(dailyStatus(record, 23 * HOUR, 24, REWARDS)).toEqual({ ready: false, readyAt: 24 * HOUR, day: 3, amount: 100 })
    expect(dailyStatus(record, 24 * HOUR, 24, REWARDS)).toEqual({ ready: true, readyAt: 24 * HOUR, day: 3, amount: 100 })
    expect(dailyStatus(record, 48 * HOUR, 24, REWARDS).day).toBe(3)
    expect(dailyStatus(record, 48 * HOUR + 1, 24, REWARDS)).toEqual({ ready: true, readyAt: 24 * HOUR, day: 1, amount: 50 })
    expect(dailyStatus(record, 2 * HOUR, 1, REWARDS)).toEqual({ ready: true, readyAt: HOUR, day: 3, amount: 100 })
    expect(dailyStatus(record, 60_000, 0, REWARDS)).toEqual({ ready: true, readyAt: 60_000, day: 3, amount: 100 })
  })

  function steps(paid = 50): ClaimSteps & { log: string[] } {
    const log: string[] = []
    return {
      log,
      hasWallet: () => true,
      pay: (amount) => { log.push(`pay ${amount}`); return paid },
      record: (next) => { log.push(`record day ${next.streak}`); return true },
      undo: () => { log.push('undo') }
    }
  }

  it('records the claim, then pays it', () => {
    const run = steps()
    expect(settleClaim(dailyStatus(undefined, 5000, 24, REWARDS), 5000, run)).toEqual({ type: 'paid', amount: 50, day: 1, record: { at: 5000, streak: 1 } })
    expect(run.log).toEqual(['record day 1', 'pay 50'])
  })

  it('takes nothing when it is refused, and puts the record back when the payment fails', () => {
    const early = steps()
    expect(settleClaim(dailyStatus({ at: 0, streak: 1 }, HOUR, 24, REWARDS), HOUR, early)).toEqual({ type: 'refused', reason: 'not-yet', readyAt: 24 * HOUR })
    expect(early.log).toEqual([])
    const noWallet = { ...steps(), hasWallet: () => false }
    expect(settleClaim(dailyStatus(undefined, 0, 24, REWARDS), 0, noWallet).type).toBe('refused')
    expect(settleClaim(dailyStatus(undefined, 0, 24, []), 0, steps())).toEqual({ type: 'refused', reason: 'no-reward' })
    const unpaid = steps(0)
    expect(settleClaim(dailyStatus(undefined, 0, 24, REWARDS), 0, unpaid)).toEqual({ type: 'refused', reason: 'no-wallet' })
    expect(unpaid.log).toEqual(['record day 1', 'pay 50', 'undo'])
  })

  it('repairs records from storage and the wire', () => {
    expect(readDailyRecords({ chest: { at: 10.7, streak: 3 }, bad: { at: -1, streak: 1 }, none: { at: 5, streak: 0 }, x: 'y' }))
      .toEqual({ chest: { at: 10, streak: 3 } })
    expect(readDailyRecords(null)).toEqual({})
    // a scene that renamed its rewards many times never loses the claim of the one it has
    const old = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`old ${i}`, { at: 1, streak: 1 }]))
    expect(readDailyRecords({ ...old, chest: { at: 10, streak: 3 } }, ['chest']).chest).toEqual({ at: 10, streak: 3 })
    expect(readDailyRecords([{ at: 1, streak: 1 }])).toEqual({})
  })

  it('writes the countdown and fills its texts', () => {
    expect(countdownText(13 * HOUR + 20 * 60_000 + 4_200)).toBe('13:20:05')
    expect(countdownText(245_000)).toBe('4:05')
    expect(countdownText(-5)).toBe('0:00')
    expect(fillText('Back in {time}', { time: '4:05' })).toBe('Back in 4:05')
    expect(fillText('+{amount} {currency} · Day {day}', { amount: 75, currency: 'Coins', day: 2 })).toBe('+75 Coins · Day 2')
    expect(fillText('Day {day} {x}', { day: 1 })).toBe('Day 1 {x}')
  })
})
