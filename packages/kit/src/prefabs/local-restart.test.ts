import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Vector3 } from '@dcl/sdk/math'
import { LocalRestart } from '../../runtime-modules/localRestart'

const host = vi.hoisted(() => ({
  player: null as { position: Vector3 } | null,
  movePlayerTo: vi.fn<() => Promise<{ success: boolean }>>()
}))
vi.mock('~system/RestrictedActions', () => ({ movePlayerTo: host.movePlayerTo }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { PlayerEntity: 1 },
  Transform: { getOrNull: (entity: number) => (entity === 1 ? host.player : null) }
}))

const start = Vector3.create(3, 0.5, 2)
const pickup = Vector3.create(8, 0, 5)

describe('LocalRestart', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.spyOn(console, 'log').mockImplementation(() => {})
    host.player = { position: pickup }
    host.movePlayerTo.mockReset().mockResolvedValue({ success: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('blocks the old pickup after RPC success and re-arms on the first observed arrival', async () => {
    const restart = new LocalRestart()
    const cameraTarget = Vector3.create(3, 1, 7)
    let collected = 0
    function update(): void {
      if (restart.pending()) return
      if (host.player?.position === pickup) collected++
    }
    expect(restart.pending()).toBe(false)
    restart.move(start, cameraTarget)
    expect(host.movePlayerTo).toHaveBeenCalledWith({ newRelativePosition: start, cameraTarget })
    await Promise.resolve()
    update()
    vi.advanceTimersByTime(2000)
    update()
    expect(collected).toBe(0)
    expect(restart.failed).toBe(false)
    host.player = { position: Vector3.create(3.1, 0, 2) }
    expect(restart.pending()).toBe(false)
    host.player = { position: pickup }
    update()
    expect(collected).toBe(1)
  })

  it('reports a negative SDK response without unlocking the last zone', async () => {
    host.movePlayerTo.mockResolvedValueOnce({ success: false })
    const restart = new LocalRestart()
    restart.move(start)
    await Promise.resolve()
    expect(restart.failed).toBe(true)
    expect(restart.pending()).toBe(true)
  })

  it('keeps the gate closed on missing transforms, other floors and timeout until the player walks to start', () => {
    const restart = new LocalRestart()
    restart.move(start)
    host.player = null
    expect(restart.pending()).toBe(true)
    host.player = { position: Vector3.create(3, 4, 2) }
    expect(restart.pending()).toBe(true)
    host.player = { position: pickup }
    vi.advanceTimersByTime(5000)
    expect(restart.pending()).toBe(true)
    expect(restart.failed).toBe(true)
    expect(restart.pending()).toBe(true)
    expect(console.log).toHaveBeenCalledTimes(1)
    host.player = { position: start }
    expect(restart.pending()).toBe(false)
    expect(restart.failed).toBe(false)
  })

  it('reports rejection without retriggering and permits an immediate retry', async () => {
    host.movePlayerTo.mockRejectedValueOnce(new Error('denied'))
    const restart = new LocalRestart()
    restart.move(start)
    await Promise.resolve()
    expect(restart.failed).toBe(true)
    expect(restart.pending()).toBe(true)
    restart.move(start)
    expect(restart.failed).toBe(false)
    expect(restart.pending()).toBe(true)
    host.player = { position: start }
    expect(restart.pending()).toBe(false)
  })

  it('ignores completion of a cancelled request during another round', async () => {
    let rejectFirst!: (reason: Error) => void
    host.movePlayerTo.mockReturnValueOnce(new Promise((_, reject) => { rejectFirst = reject }))
    const restart = new LocalRestart()
    restart.move(start)
    restart.cancel()
    expect(restart.pending()).toBe(false)
    const other = Vector3.create(1, 0, 1)
    restart.move(other)
    rejectFirst(new Error('cancelled'))
    await Promise.resolve()
    host.player = { position: start }
    expect(restart.pending()).toBe(true)
    expect(restart.failed).toBe(false)
    host.player = { position: other }
    expect(restart.pending()).toBe(false)
  })
})
