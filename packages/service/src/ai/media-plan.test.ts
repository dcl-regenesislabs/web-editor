import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMediaPlan, NO_MEDIA_PLAN, readPlanHistory } from './media-plan.ts'

const claims = Buffer.from(JSON.stringify({ 'https://api.openai.com/auth': { chatgpt_account_id: 'acct-synthetic' } })).toString('base64url')
const token = async () => `e30.${claims}.synthetic-signature`
const NOW = Date.parse('2026-12-24T03:00:00Z')
const week = (starts_at: string, ends_at: string, used_basis_points: number, rows: unknown[] = []) =>
  ({ window_minutes: 10080, starts_at, ends_at, used_basis_points, breakdowns: [{ dimension: 'surface', rows: [{ key: 'cli', basis_points: 1 }] }, { dimension: 'model', rows }] })
const history = {
  data_as_of: '2026-12-23T00:00:00Z',
  periods: [
    { ...week('2026-12-24T00:00:00Z', '2026-12-24T05:00:00Z', 9000), window_minutes: 300 },
    week('2026-12-18T01:09:45Z', '2026-12-19T21:48:06Z', 995),
    week('2026-12-19T22:07:47.926000Z', '2026-12-26T22:07:47.926000Z', 1592.425677, [{ key: 'small', basis_points: 0.0176 }, { key: 'large', basis_points: 1592.408 }])
  ]
}

afterEach(() => { vi.unstubAllGlobals() })

describe('the ChatGPT plan reading', () => {
  it('takes the running week to hundredths, with what it went to, largest first', () => {
    expect(readPlanHistory(history, NOW)).toEqual({
      weeklyPercent: 15.9243, resetsAt: '2026-12-26T22:07:47.926Z', asOf: '2026-12-23T00:00:00Z',
      models: [{ model: 'large', percent: 15.9241 }, { model: 'small', percent: 0.0002 }]
    })
    expect(readPlanHistory({ periods: [history.periods[1]] }, NOW)).toBeNull()
    expect(readPlanHistory('nonsense', NOW)).toBeNull()
  })

  it('keeps the last reading when ChatGPT does not answer, and says so once', async () => {
    const answers = [Response.json(history), new Response('', { status: 503 }), new Response('', { status: 503 })]
    vi.stubGlobal('fetch', vi.fn(async () => answers.shift()))
    const logError = vi.fn()
    const plan = createMediaPlan({ token, logError, now: () => NOW })
    expect(plan.view()).toEqual(NO_MEDIA_PLAN)
    for (let i = 0; i < 3; i++) await plan.refresh()
    expect(plan.view()).toMatchObject({ weeklyPercent: 15.9243, checkedAt: '2026-12-24T03:00:00.000Z' })
    expect(logError).toHaveBeenCalledTimes(1)
  })
})
