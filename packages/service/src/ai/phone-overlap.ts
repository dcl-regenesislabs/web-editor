import { object } from '../../../contract/src/assistant.ts'

// A separate Play request may still need the initial game state for its next observation.
export function layoutBeforeStop(calls: { id?: unknown; name?: unknown; arguments?: unknown }[]): string | undefined {
  const check = calls.at(-2)
  const stop = calls.at(-1)
  if (check?.name === 'mobile_check' && typeof check.id === 'string' && stop?.name === 'playtest' &&
      object(stop.arguments) && stop.arguments.action === 'stop') return check.id
}

// Only cross desktop checks in the same model response. A write, camera move or implicit
// view between the two could change the scene or which viewport the assistant sees.
export function phoneLead(calls: { id?: unknown; name?: unknown; arguments?: unknown }[]): string | undefined {
  const phone = calls.findIndex(c => c.name === 'view' && object(c.arguments) && c.arguments.target === 'mobile')
  if (phone <= 0) return
  const request = calls[phone].arguments
  if (!object(request) || request.openIfClosed !== true || !plainView(request)) return
  let i = phone - 1
  const previous = calls[i]
  if (previous.name === 'view' && object(previous.arguments) && previous.arguments.target === 'editor' && plainView(previous.arguments)) i--
  const start = calls[i]
  const desktop = start?.name === 'playtest' && object(start.arguments) && start.arguments.action === 'start' &&
    (start.arguments.platform === undefined || start.arguments.platform === 'desktop')
  const lead = desktop ? start : i < phone - 1 ? previous : undefined
  return typeof lead?.id === 'string' ? lead.id : undefined
}

function plainView(args: Record<string, unknown>) {
  return Object.keys(args).every(key => ['target', 'openIfClosed', 'label'].includes(key))
}
