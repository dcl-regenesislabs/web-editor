import type { ValidationSample } from '@dcl-editor/contract'
import { log } from '../log'

declare const __EDITOR_VALIDATION_WORKER__: boolean
const enabled = () => typeof __EDITOR_VALIDATION_WORKER__ !== 'undefined' && __EDITOR_VALIDATION_WORKER__

// In a hidden tab a chain of short window timers can take seconds per tick.
// Only active validation tools need a clock for their input and polling waits.
const source = 'onmessage = ({data: [id, ms]}) => setTimeout(() => postMessage(id), ms)'
const pending = new Map<number, () => void>()
let clock: Worker | undefined
let users = 0
let disabled = false
let next = 0
let workerTicks = 0

function stopClock(): void {
  clock?.terminate()
  clock = undefined
  pending.clear()
}

function failed(reason: unknown): void {
  disabled = true
  stopClock()
  log.warn('Validation will use page timers', reason)
}

function startClock(): Worker {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  try {
    const worker = new Worker(url)
    worker.onmessage = ({ data }: MessageEvent<number>) => {
      const finish = pending.get(data)
      if (!finish) return
      workerTicks++
      finish()
    }
    worker.onerror = (event) => { if (clock === worker) failed(event.message) }
    return worker
  } finally {
    URL.revokeObjectURL(url)
  }
}

// A completely covered window may stay visible to the Page Visibility API while
// frame callbacks stall. Include both edges, even if no frame arrived at all.
function observeFrames(tab: Document) {
  const view = tab.defaultView
  if (!view?.requestAnimationFrame || !view.cancelAnimationFrame) return
  const start = performance.now()
  let last = start
  let maxGap = 0
  let frames = 0
  let focus: NonNullable<ValidationSample['render']>['focus'] = tab.hasFocus() ? 'focused' : 'unfocused'
  const changed = () => { focus = 'mixed' }
  view.addEventListener('focus', changed)
  view.addEventListener('blur', changed)
  const tick = () => {
    const now = performance.now()
    maxGap = Math.max(maxGap, now - last)
    last = now
    frames++
    id = view.requestAnimationFrame(tick)
  }
  let id = view.requestAnimationFrame(tick)
  return () => {
    view.cancelAnimationFrame(id)
    view.removeEventListener('focus', changed)
    view.removeEventListener('blur', changed)
    const end = performance.now()
    return { focus, frames, elapsedMs: Math.round(end - start), maxGapMs: Math.round(Math.max(maxGap, end - last)) }
  }
}

type Report = (sample: ValidationSample) => void

export function withValidationClock<T>(work: () => Promise<T>, report?: Report): Promise<T> {
  return measured(work, report, true)
}

export function withSceneTiming<T>(work: () => Promise<T>, report?: Report): Promise<T> {
  return measured(work, report, false)
}

async function measured<T>(work: () => Promise<T>, report: Report | undefined, useClock: boolean): Promise<T> {
  const tab = report && typeof document !== 'undefined' ? document : undefined
  const finish = tab && observeFrames(tab)
  const before = workerTicks
  let visibility: ValidationSample['visibility'] = tab?.visibilityState === 'hidden' ? 'hidden' : 'visible'
  const changed = () => { visibility = 'mixed' }
  tab?.addEventListener?.('visibilitychange', changed)
  if (useClock) users++
  try {
    return await work()
  } finally {
    tab?.removeEventListener?.('visibilitychange', changed)
    const clock = !useClock ? 'none' : !enabled() ? 'control' : disabled ? 'fallback' : workerTicks !== before ? 'worker' : 'page'
    if (useClock && --users === 0) {
      stopClock()
      disabled = false
    }
    if (tab) report?.({ visibility, clock, ...(finish ? { render: finish() } : {}) })
  }
}

export function validationDelay(ms: number): Promise<void> {
  if (!enabled() || !users || disabled || typeof document === 'undefined' || document.visibilityState !== 'hidden' || typeof Worker === 'undefined')
    return new Promise(resolve => setTimeout(resolve, ms))
  return new Promise(resolve => {
    const id = ++next
    const finish = () => {
      clearTimeout(fallback)
      pending.delete(id)
      resolve()
    }
    const fallback = setTimeout(finish, ms)
    try {
      clock ??= startClock()
      pending.set(id, finish)
      clock.postMessage([id, ms])
    } catch (error) {
      failed(error)
    }
  })
}
