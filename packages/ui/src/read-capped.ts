// streamed, so an oversized or lying content-length can't fill memory first
export async function readCapped(res: Response, max: number): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(res.headers.get('content-length')) > max || res.body === null) {
    await res.body?.cancel()
    throw new Error(`File exceeds the ${max / 1024 / 1024} MB limit.`)
  }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > max) throw new Error(`File exceeds the ${max / 1024 / 1024} MB limit.`)
      chunks.push(value)
    }
  } finally {
    await reader.cancel()
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  return bytes
}
