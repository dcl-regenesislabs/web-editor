/** At most `cap` bytes of body; null once it is longer, 'timeout' past `deadlineMs` or once it falls behind `pace`. */
export async function readUpTo(request: Request, cap: number, deadlineMs: number,
  pace?: { graceMs: number; bytesPerSecond: number }): Promise<Uint8Array | null | 'timeout'> {
  if (request.body == null) return new Uint8Array(0)
  const reader = request.body.getReader()
  const out = new Uint8Array(cap)
  let late = false
  let offset = 0
  const drop = () => {
    late = true
    void reader.cancel().catch(() => console.warn('[project-storage] Request cancellation failed'))
  }
  const timer = setTimeout(drop, deadlineMs)
  const started = Date.now()
  const watch = pace === undefined ? undefined : setInterval(() => {
    if (offset < (Date.now() - started - pace.graceMs) / 1000 * pace.bytesPerSecond) drop()
  }, 1000)
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (late) return 'timeout'
      if (done) return out.subarray(0, offset)
      if (offset + value.length > cap) {
        await reader.cancel()
        return null
      }
      out.set(value, offset)
      offset += value.length
    }
  } catch (error) {
    if (late) return 'timeout'
    throw error
  } finally {
    clearTimeout(timer)
    clearInterval(watch)
  }
}
