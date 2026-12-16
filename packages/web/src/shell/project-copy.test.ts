import { describe, expect, it, vi } from 'vitest'
import { prepareProjectCopy } from './project-copy'

function scene() {
  const open = { id: 'garden' }
  return {
    current: () => open,
    writes: () => Promise.resolve(),
    flushPendingSave: vi.fn(async () => ({ ok: true })),
    hasPendingSave: () => false,
    autoSaveStatus: () => 'saved'
  }
}

describe('copying a project', () => {
  it('includes the model binding when the GLB arrived ahead of the composite', async () => {
    const source = scene()
    let binding = 'box'
    let finish!: () => void
    const save = new Promise<void>((resolve) => { finish = resolve })
    source.flushPendingSave.mockImplementation(async () => {
      source.writes = () => save.then(() => { binding = 'bench.glb' })
      return { ok: true }
    })
    const snapshot = prepareProjectCopy(source)('garden').then(() => binding)
    await new Promise<void>((resolve) => setTimeout(resolve, 0))
    finish()
    expect(await snapshot).toBe('bench.glb')
  })

  it('leaves the open scene alone when exporting another project', async () => {
    const source = scene()
    await prepareProjectCopy(source)('orchard')
    expect(source.flushPendingSave).not.toHaveBeenCalled()
  })

  it.each([
    { flushPendingSave: async () => ({ ok: false }) },
    { autoSaveStatus: () => 'error' },
    { hasPendingSave: () => true },
    { current: () => ({ id: 'garden' }) }
  ])('rejects a stale copy on failed save, new edits or reopening the project (%#)', async (change) => {
    await expect(prepareProjectCopy({ ...scene(), ...change })('garden')).rejects.toThrow(/successful save/)
  })
})
