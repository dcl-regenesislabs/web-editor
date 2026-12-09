// The pictures of one held key or touch, sized to fit one tool result. Four frames of a running game passed
// the 500,000 characters a result may hold in a recorded run: two during the hold and one after release fit.
import { resultPictureLimit, type ModelPreview } from '@dcl-editor/contract'

/** When a hold of at least 500 ms is pictured: early, for short work, then in another phase of a repeating motion. */
export function holdFrameOffsets(durationMs: number): number[] {
  return durationMs >= 500 ? [Math.min(150, durationMs * 0.17), Math.min(730, durationMs * 0.43)] : []
}

/** Leaves out the pictures one result cannot hold; the frame after release, the last one, is kept first. */
export function framesWithinResult<F extends { view?: ModelPreview }>(frames: F[]): Array<F | (Omit<F, 'view'> & { note: string })> {
  const accept = resultPictureLimit()
  const kept = new Set([...frames.slice(-1), ...frames.slice(0, -1)].filter((frame) => frame.view === undefined || accept(frame.view)))
  return frames.map((frame) => {
    if (kept.has(frame)) return frame
    const { view: _view, ...timing } = frame
    return { ...timing, note: 'Picture left out: the frames together passed what one result may hold.' }
  })
}
