export interface PreviewTouchPoint { x: number; y: number }
export interface PreviewTouch extends PreviewTouchPoint { moveTo?: PreviewTouchPoint }
export interface PreviewTouchRequest { touches: PreviewTouch[]; durationMs: number }
export interface PreviewTouchResult { startedAtMs: number; endedAtMs: number; touches: number }

function point(value: unknown): value is PreviewTouchPoint {
  if (typeof value !== 'object' || value === null) return false
  const p = value as Record<string, unknown>
  return [p.x, p.y].every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1)
}

export function previewTouchRequest(value: Record<string, unknown>): PreviewTouchRequest {
  const durationMs = value.durationMs ?? 150
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 0 || durationMs > 5000) {
    throw new Error('Touch durationMs must be between 0 and 5000.')
  }
  if (!Array.isArray(value.touches) || value.touches.length < 1 || value.touches.length > 2) throw new Error('Give one or two touches.')
  const touches = value.touches.map((raw: unknown): PreviewTouch => {
    if (!point(raw)) throw new Error('Touch coordinates must be fractions of the mobile canvas between 0 and 1.')
    const moveTo = (raw as PreviewTouch).moveTo
    if (moveTo !== undefined && !point(moveTo)) throw new Error('moveTo needs mobile canvas x/y fractions between 0 and 1.')
    return { x: raw.x, y: raw.y, ...(moveTo === undefined ? {} : { moveTo: { x: moveTo.x, y: moveTo.y } }) }
  })
  return { touches, durationMs }
}
