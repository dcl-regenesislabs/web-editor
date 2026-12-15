export function scriptError(error: unknown, source: string): string {
  if (!(error instanceof Error)) return String(error)
  const frame = error.stack?.split('\n').slice(1).find(line => line.includes('<anonymous>:'))
  const match = frame && /<anonymous>:(\d+):(\d+)\)?$/.exec(frame.trim())
  if (!match) return error.message
  // The Function constructor adds two lines ahead of the body in V8.
  const line = Number(match[1]) - 2
  const col = Number(match[2])
  const row = source.split('\n')[line - 1]
  if (!row || !col || col > row.length + 1) return error.message
  return `Model script line ${line}, column ${col}. ${error.message}`
}
