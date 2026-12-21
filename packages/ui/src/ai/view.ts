// What the assistant sees when it asks: the engine's frame, framed on an entity when it names one,
// shrunk to a size a model reads well. The editor's panels are DOM over the canvas, so they are
// not in the capture; the editor scene's own gizmos are.
import { consoleCommand } from '../engine/console'
import { withActiveViewport } from '../engine/viewport-activity'
import { uiFocusEntity } from '../actions/selection'
import { resolveEntityRef } from './request-format'
import { state, isUiEntity } from '@scene/state'
import { modelFraming } from './model-framing'
import { frameChanges, sampleFrame } from './frame-changes'
import { isReservedEntity, resultPictureLimit, type ModelPreview } from '@dcl-editor/contract'
import { uiHoldCamera, uiPoseCamera, uiReleaseCamera } from '../actions/viewport'
import { captureMobileView } from './mobile-view'
import type { ViewRequest } from './view-request'

export { viewRequest, type Point, type ViewRequest } from './view-request'

const MAX_SIDE = 1024
// the focus tween is 0.3 s; the frame after it has the new view
const FOCUS_SETTLE_MS = 700
const RELOAD_SETTLE_MS = 2000
const RELOAD_TRIES = 5
// The engine answers a screenshot in well under a second; a capture that takes longer than these is stuck (a scene
// reloading, a phone preview that never gets ready) and would otherwise hold the turn until the service gives up.
export const VIEW_TIMEOUT_MS = 45_000
export const MOBILE_VIEW_TIMEOUT_MS = 90_000

function withDeadline<T>(signal: AbortSignal, ms: number, message: string, work: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const inner = new AbortController()
  const forward = (): void => inner.abort(signal.reason)
  signal.addEventListener('abort', forward, { once: true })
  if (signal.aborted) forward()
  let timer: ReturnType<typeof setTimeout> | undefined
  // a console call that never answers ignores the signal, so the race is what ends the wait
  const ended = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => inner.abort(new Error(message)), ms)
    const stop = (): void => reject(inner.signal.reason instanceof Error ? inner.signal.reason : new Error('The view was cancelled.'))
    if (inner.signal.aborted) stop()
    else inner.signal.addEventListener('abort', stop, { once: true })
  })
  return Promise.race([work(inner.signal), ended]).finally(() => {
    clearTimeout(timer)
    signal.removeEventListener('abort', forward)
  })
}

async function frame(signal: AbortSignal): Promise<ImageBitmap> {
  const png = await consoleCommand('/screenshot')
  signal.throwIfAborted()
  return createImageBitmap(await (await fetch(`data:image/png;base64,${png.trim()}`)).blob())
}

function isBlack(bitmap: ImageBitmap): boolean {
  const probe = new OffscreenCanvas(16, 16)
  const ctx = probe.getContext('2d')
  if (ctx === null) return false
  ctx.drawImage(bitmap, 0, 0, 16, 16)
  const data = ctx.getImageData(0, 0, 16, 16).data
  let sum = 0
  for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i + 1] + data[i + 2]
  return sum / (data.length / 4) < 12
}

export interface ViewCapture {
  mimeType: 'image/jpeg'
  image: string
  width: number
  height: number
  framed: string | null
  comparison?: { elapsedMs: number; changedPercent: number[]; later?: ModelPreview }
}

// The creator's camera comes back where it was once the picture is taken.
export async function captureView(request: ViewRequest, signal: AbortSignal, maxSide = MAX_SIDE): Promise<ViewCapture> {
  const phone = window.editorShell?.phonePreviewState?.()
  const mobile = request.target === 'mobile' || (request.target === undefined && phone?.mode === 'embedded' && request.from === null && request.entity === null && request.lookAt === null)
  if (mobile) {
    if (request.from !== null || request.entity !== null || request.lookAt !== null) throw new Error('Mobile captures use the current player camera. Use target: editor for entity framing or camera positioning.')
    const capture = await withDeadline(signal, MOBILE_VIEW_TIMEOUT_MS,
      `The mobile preview did not give a picture within ${MOBILE_VIEW_TIMEOUT_MS / 1000} s. Retry once it is ready, or carry on without it.`,
      (inner) => captureMobileView(request.openIfClosed === true, inner))
    return { ...capture, framed: 'mobile preview' }
  }
  // An embedded phone can cover the desktop between its first frame and the comparison frame.
  return withActiveViewport(async () => {
    const moving = request.from !== null || request.entity !== null
    if (moving) await uiHoldCamera()
    try {
      return await withDeadline(signal, VIEW_TIMEOUT_MS,
        `The engine did not give a picture within ${VIEW_TIMEOUT_MS / 1000} s; the scene may still be reloading. Retry, or carry on without it.`,
        (inner) => captureFrame(request, inner, maxSide))
    } finally {
      if (moving) await uiReleaseCamera()
    }
  })
}

async function captureFrame({ entity, from, lookAt, compareFrames }: ViewRequest, signal: AbortSignal, maxSide: number): Promise<ViewCapture> {
  let framed: string | null = null
  if (from !== null) {
    await uiPoseCamera(from, lookAt)
    framed = `from ${from.x} ${from.y} ${from.z}${lookAt === null ? '' : ` towards ${lookAt.x} ${lookAt.y} ${lookAt.z}`}`
    await new Promise((resolve) => setTimeout(resolve, FOCUS_SETTLE_MS))
    signal.throwIfAborted()
  } else if (entity !== null) {
    const id = resolveEntityRef(state.snapshot, entity)
    if (id === null || isReservedEntity(id) || isUiEntity(state.snapshot, id)) throw new Error('No editable entity matches that reference.')
    const pose = compareFrames && state.frozen && modelFraming(state.snapshot, id)
    if (pose) await uiPoseCamera(pose.from, pose.lookAt)
    else uiFocusEntity(id)
    framed = entity
    await new Promise((resolve) => setTimeout(resolve, FOCUS_SETTLE_MS))
    signal.throwIfAborted()
  }
  let bitmap = await frame(signal)
  // new content or a build re-instances the scene, and its frames are black until it is back
  for (let tries = 0; tries < RELOAD_TRIES && isBlack(bitmap); tries++) {
    bitmap.close()
    await new Promise((resolve) => setTimeout(resolve, RELOAD_SETTLE_MS))
    signal.throwIfAborted()
    bitmap = await frame(signal)
  }
  const firstAt = performance.now()
  const canvas = scaled(bitmap, maxSide)
  const result: ViewCapture = { ...await encode(canvas), framed }
  if (!compareFrames || state.frozen) return result

  const first = sampleFrame(canvas)
  if (!first) return result
  await new Promise(resolve => setTimeout(resolve, 320))
  signal.throwIfAborted()
  const second = await frame(signal)
  const elapsedMs = Math.round(performance.now() - firstAt)
  if (state.frozen || isBlack(second)) {
    second.close()
    return result
  }
  const later = scaled(second, maxSide)
  const last = sampleFrame(later)
  if (last) {
    result.comparison = { elapsedMs, changedPercent: frameChanges(first, last) }
    const preview = await encode(scaled(await createImageBitmap(later), 512))
    const fits = resultPictureLimit()
    if (fits(result) && fits(preview)) result.comparison.later = preview
  }
  return result
}

function scaled(bitmap: ImageBitmap, side: number) {
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d')
  try {
    if (ctx === null) throw new Error('The view could not be drawn.')
    ctx.drawImage(bitmap, 0, 0, width, height)
    return canvas
  } finally {
    bitmap.close()
  }
}

async function encode(canvas: OffscreenCanvas): Promise<ModelPreview> {
  const { width, height } = canvas
  const jpeg = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 })
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('The view could not be encoded.'))
    reader.readAsDataURL(jpeg)
  })
  return { mimeType: 'image/jpeg', image: url.slice(url.indexOf(',') + 1), width, height }
}
