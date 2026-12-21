import { object, type ValidationSample } from '@dcl-editor/contract'

type Counts = NonNullable<ValidationSample['children']>

// The browser gives each call its own deadline signal. Keep measurements off the tool answer.
const samples = new WeakMap<AbortSignal, Counts>()

export function recordChildren(signal: AbortSignal, items: unknown[]): void {
  const requested = items.filter(item => object(item) && item.type === 'createEntity' && item.parent !== undefined && item.parent !== '0').length
  if (requested) samples.set(signal, { requested, groups: 0, grouped: 0, applied: 0, retry: 0 })
}

export function childCounts(signal: AbortSignal): Counts | undefined {
  return samples.get(signal)
}
