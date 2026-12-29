/** A fixed window per key, in this process's memory. */
export function createWindow(windowMs: number) {
  const windows = new Map<string, { start: number; count: number }>()
  return {
    /** The seconds until the window resets when `limit` is spent, else 0 (and the call is counted). */
    take(key: string, now: number, limit: number): number {
      if (windows.size > 10_000) for (const [other, w] of windows) if (now - w.start >= windowMs) windows.delete(other)
      let window = windows.get(key)
      if (window === undefined || now - window.start >= windowMs) {
        window = { start: now, count: 0 }
        windows.set(key, window)
      }
      if (window.count >= limit) return Math.max(1, Math.ceil((window.start + windowMs - now) / 1000))
      window.count++
      return 0
    }
  }
}

/** The last answer per key, for `ttlMs`. */
export function cached<T>(ttlMs: number, now: () => number) {
  const entries = new Map<string, { value: T; at: number }>()
  return async (key: string, load: () => Promise<T>): Promise<T> => {
    const hit = entries.get(key)
    if (hit !== undefined && now() - hit.at < ttlMs) return hit.value
    const value = await load()
    entries.set(key, { value, at: now() })
    return value
  }
}
