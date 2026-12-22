import { describe, expect, it } from 'vitest'
import * as notices from '@scene/notices'
import { simpleNotice } from './simple-notice'

describe('what Simple mode says of a notice', () => {
  it.each(['saved → assets/scene/main.composite', 'restarting…', 'restarted', 'Placed Spawner — ready on next Play', 'Guard now matches this copy'])(
    'leaves out the routine %s',
    (notice) => expect(simpleNotice(notice)).toBeNull()
  )

  it('has its own words for each notice of the scene, with no detail of the engine and no control it does not have', () => {
    for (const notice of Object.values(notices)) {
      const said = simpleNotice(`${notice}: Error: rpc timed out`)
      expect(said, notice).not.toBeNull()
      expect(said, notice).not.toMatch(/Error|rpc|Pause|composite|—/)
    }
  })

  it('shows a failure nobody worded for it as it comes', () => {
    expect(simpleNotice('import failed: too big')).toBe('import failed: too big')
  })
})
