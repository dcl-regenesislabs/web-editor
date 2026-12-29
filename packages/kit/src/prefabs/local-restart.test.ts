import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Vector3 } from '@dcl/sdk/math'
import { LocalRestart } from '../../runtime-modules/localRestart'
import { LocalLife } from '../../runtime-modules/localLife'

const host = vi.hoisted(() => ({
  player: null as { position: Vector3 } | null,
  movePlayerTo: vi.fn<() => Promise<{ success?: boolean }>>(),
  unlock: vi.fn()
}))
vi.mock('../../runtime-modules/playerControls', () => ({ lockTravel: () => host.unlock }))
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
    host.unlock.mockClear()
    host.movePlayerTo.mockReset().mockResolvedValue({ success: true })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  it('plays one defeat, waits for the actual respawn and protects the first frames back', async () => {
    const life = new LocalLife(.5)
    const checkpoint = { ...start }
    expect(life.defeat(1, checkpoint)).toBe(true)
    checkpoint.x = 40
    life.update(.7)
    expect(life.phase).toBe('down')
    expect(life.defeat(1)).toBe(false)
    expect(host.movePlayerTo).not.toHaveBeenCalled()
    life.update(.4)
    life.respawn(pickup)
    await Promise.resolve()
    expect(host.movePlayerTo).toHaveBeenCalledTimes(1)
    expect(host.movePlayerTo).toHaveBeenCalledWith({ newRelativePosition: { ...start, y: start.y + 0.05 }, cameraTarget: undefined })
    expect(life.update(1)).toBe(false)
    expect(life.phase).toBe('moving')
    expect(host.unlock).not.toHaveBeenCalled()
    host.player = { position: start }
    expect(life.update(.1)).toBe(true)
    expect(life.phase).toBe('active')
    expect(host.unlock).toHaveBeenCalledTimes(1)
    expect(life.defeat(1)).toBe(false)
    expect(life.update(.5)).toBe(false)
    expect(life.defeat(.5)).toBe(true)
    life.update(2)
    expect(life.phase).toBe('out')
    expect(host.movePlayerTo).toHaveBeenCalledTimes(1)
    life.cancel()
    expect(host.unlock).toHaveBeenCalledTimes(2)
  })

  it('never revives a falling player off checkpoint on rejection and permits a manual retry', async () => {
    host.movePlayerTo.mockResolvedValueOnce({ success: false })
    const life = new LocalLife()
    life.respawn(start)
    host.player = { position: { ...pickup, y: -5 } }
    await Promise.resolve()
    expect(life.update(.1)).toBe(false)
    expect(life.phase).toBe('failed')
    expect(host.unlock).toHaveBeenCalledTimes(1)
    life.respawn(start)
    host.player = { position: start }
    expect(life.update(.1)).toBe(true)
    expect(life.phase).toBe('active')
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

  it('takes the empty answer of the mobile explorer as a move that was made', async () => {
    host.movePlayerTo.mockResolvedValueOnce({})
    const restart = new LocalRestart()
    restart.move(start)
    await Promise.resolve()
    expect(restart.failed).toBe(false)
    expect(restart.pending()).toBe(true)
    host.player = { position: start }
    expect(restart.pending()).toBe(false)
    expect(console.log).not.toHaveBeenCalled()
  })

  it('reopens after the timeout when the move landed off start', () => {
    const restart = new LocalRestart()
    restart.move(start)
    host.player = { position: Vector3.create(4.5, 0.5, 2) }
    expect(restart.pending()).toBe(true)
    vi.advanceTimersByTime(5000)
    expect(restart.pending()).toBe(false)
    expect(restart.failed).toBe(false)
  })

  it('reopens after a refused move once the player walks away from the last pickup', async () => {
    host.movePlayerTo.mockResolvedValueOnce({ success: false })
    const restart = new LocalRestart()
    restart.move(start)
    await Promise.resolve()
    host.player = { position: Vector3.create(pickup.x + 1.5, pickup.y, pickup.z) }
    expect(restart.pending()).toBe(true)
    expect(restart.failed).toBe(true)
    host.player = { position: Vector3.create(pickup.x + 2, pickup.y, pickup.z) }
    expect(restart.pending()).toBe(false)
    expect(restart.failed).toBe(false)
  })

  it('keeps the gate closed on missing transforms, other floors and timeout while the player stays on the last pickup', () => {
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
