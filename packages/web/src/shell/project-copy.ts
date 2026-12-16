interface CopySource {
  current(): { id: string } | null
  writes(): Promise<unknown>
  flushPendingSave(): Promise<{ ok: boolean }>
  hasPendingSave(): boolean
  autoSaveStatus(): string
}

// Asset files can land before the debounced composite that places them.
export function prepareProjectCopy(source: CopySource): (id: string) => Promise<void> {
  return async (id) => {
    const project = source.current()
    if (project?.id !== id) return
    const { ok } = await source.flushPendingSave()
    await source.writes()
    if (!ok || source.current() !== project || source.hasPendingSave() || source.autoSaveStatus() === 'error') {
      throw new Error('The latest scene edits could not be copied. Wait for a successful save and try again.')
    }
  }
}
