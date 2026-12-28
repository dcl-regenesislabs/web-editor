/** At most `cap` bytes of body; null once it is longer, 'timeout' past `deadlineMs`. */
export async function readUpTo(request: Request, cap: number, deadlineMs: number): Promise<Uint8Array | null | 'timeout'> {
  if (request.body == null) return new Uint8Array(0)
  const reader = request.body.getReader()
  const out = new Uint8Array(cap)
  let late = false
  const timer = setTimeout(() => {
    late = true
    void reader.cancel().catch(() => console.warn('[project-storage] Request cancellation failed'))
  }, deadlineMs)
  try {
    let offset = 0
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
  }
}
