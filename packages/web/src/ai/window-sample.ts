import type { WindowSample } from '@dcl-editor/contract'

// a shorter call draws too few frames to say anything
export const MIN_SAMPLE_MS = 500

/** Watches the editor's window until the returned function is called, which answers how it drew meanwhile. */
export function watchWindow(): () => WindowSample | undefined {
  if (typeof document === 'undefined' || typeof requestAnimationFrame === 'undefined') return () => undefined
  const started = performance.now()
  let last = started
  let frames = 0
  let maxGapMs = 0
  let visibility: WindowSample['visibility'] = document.visibilityState === 'hidden' ? 'hidden' : 'visible'
  let focus: WindowSample['focus'] = document.hasFocus() ? 'focused' : 'unfocused'
  const visibilityChanged = (): void => { visibility = 'mixed' }
  const focusChanged = (): void => { focus = 'mixed' }
  const drawn = (): void => {
    const now = performance.now()
    maxGapMs = Math.max(maxGapMs, now - last)
    last = now
    frames++
    request = requestAnimationFrame(drawn)
  }
  let request = requestAnimationFrame(drawn)
  document.addEventListener('visibilitychange', visibilityChanged)
  window.addEventListener('focus', focusChanged)
  window.addEventListener('blur', focusChanged)
  return () => {
    cancelAnimationFrame(request)
    document.removeEventListener('visibilitychange', visibilityChanged)
    window.removeEventListener('focus', focusChanged)
    window.removeEventListener('blur', focusChanged)
    const now = performance.now()
    const ms = now - started
    if (ms < MIN_SAMPLE_MS) return undefined
    // a window that stopped drawing gets no last frame to measure the gap with
    return { visibility, focus, ms: Math.round(ms), frames, maxGapMs: Math.round(Math.max(maxGapMs, now - last)) }
  }
}
