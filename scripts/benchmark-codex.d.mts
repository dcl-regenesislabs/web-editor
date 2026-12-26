import type { ModelRuntime } from '@earendil-works/pi-coding-agent'

export function codexRuntime(model: string | undefined, relay: unknown, send?: typeof fetch): Promise<ModelRuntime>
