import { object } from '@dcl-editor/contract'

// a patch lays its fields over the current value, object by object: {position:{y:3}} moves one axis
export function merged(current: unknown, patch: unknown): unknown {
  if (!object(current) || !object(patch)) return patch
  const out: Record<string, unknown> = { ...current }
  for (const [key, value] of Object.entries(patch)) out[key] = merged(current[key], value)
  return out
}
