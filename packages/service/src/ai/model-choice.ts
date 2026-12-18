import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import type { ModelRuntime } from '@earendil-works/pi-coding-agent'
import { object } from '../../../contract/src/assistant.ts'
import type { AiProvider, AiProviderInfo, AiSendParams } from '../../../contract/src/shell.ts'
import { ModelChoiceError } from './types.ts'
import type { AgentFactory, ModelChoice } from './types.ts'

/** The only model id the creator's page sees; the service resolves it to the model in use. */
export const PUBLIC_MODEL = 'default'

async function readChoice(path: string): Promise<string | null> {
  let text: string
  try { text = await readFile(path, 'utf8') } catch (error) {
    if (object(error) && error.code === 'ENOENT') return null
    throw error
  }
  const saved: unknown = JSON.parse(text)
  return object(saved) && typeof saved.model === 'string' ? saved.model : null
}

async function writeChoice(path: string, model: string | null): Promise<void> {
  const temporary = `${path}.${crypto.randomUUID()}.tmp`
  try {
    await writeFile(temporary, JSON.stringify(model === null ? {} : { model }), { mode: 0o600, flag: 'wx' })
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true })
  }
}

/**
 * The one model every turn runs on: `preferredModel` (AI_MODEL), or the one an admin picked, kept at `choicePath`
 * across restarts. With neither, each provider offers all of its models.
 */
export async function createModelSelection(options: {
  runtime: ModelRuntime
  providers: Record<AiProvider, string>
  preferredModel?: string
  choicePath?: string
  logger?: { info(message: string): void }
}): Promise<{
  /** Whether a provider (pi's id) has a signed-in account. */
  signedIn(provider: string): Promise<boolean>
  providers: AgentFactory['providers']
  resolve: NonNullable<AgentFactory['resolve']>
  models: ModelChoice
}> {
  const { runtime, preferredModel, choicePath, logger } = options
  const entries = Object.entries(options.providers) as Array<[AiProvider, string]>
  const providerOf = (id: string): AiProvider | undefined =>
    entries.find(([, provider]) => runtime.getModels(provider).some((model) => model.id === id))?.[0]
  if (preferredModel !== undefined && providerOf(preferredModel) === undefined) throw new Error('AI_MODEL is not a supported model')
  let chosenModel = preferredModel ?? null
  let pinned = false
  if (choicePath !== undefined) {
    const saved = await readChoice(choicePath)
    if (saved !== null && providerOf(saved) !== undefined) {
      chosenModel = saved
      pinned = true
    } else if (saved !== null) logger?.info(`assistant model "${saved}" chosen in the dashboard is not supported; using ${chosenModel ?? 'the default'}`)
  }
  let writes: Promise<void> = Promise.resolve()
  // one read of the credential store answers for every provider: each read rereads the auth file
  const signedInProviders = async (): Promise<Set<string>> =>
    new Set((await runtime.listCredentials()).filter((c) => c.type === 'oauth').map((c) => c.providerId))

  const offered = async (): Promise<AiProviderInfo[]> => {
    const signedIn = await signedInProviders()
    return entries.map(([id, provider]) => {
      const all = runtime.getModels(provider).map((model) => model.id)
      // a configured model is the only one offered, so clients cannot pick a costlier one
      const models = chosenModel === null ? all : all.filter((model) => model === chosenModel)
      const available = signedIn.has(provider) && models.length > 0
      return {
        id, label: id === 'claude' ? 'Claude' : 'Codex', available, models,
        defaultModel: models.find((model) => model === chosenModel) ?? [...models].reverse().find((m) => m.includes('opus')) ?? models[models.length - 1] ?? ''
      }
    })
  }

  return {
    signedIn: async (provider) => (await signedInProviders()).has(provider),
    // the creator's page is told neither the provider nor the model: the service picks both for every turn
    async providers() {
      const available = (await offered()).some((provider) => provider.available)
      return [{
        id: 'claude', label: 'Assistant', available, models: [PUBLIC_MODEL], defaultModel: PUBLIC_MODEL,
        ...(!available ? { reason: 'The assistant is not signed in on the service.' } : {})
      }]
    },
    async resolve(params: AiSendParams) {
      const list = await offered()
      const asked = list.find((provider) => provider.id === params.provider && provider.available &&
        params.model !== undefined && provider.models.includes(params.model))
      if (asked !== undefined) return params
      const target = list.find((provider) => provider.available)
      if (target === undefined) throw new Error('Provider unavailable')
      return { ...params, provider: target.id, model: target.defaultModel }
    },
    models: {
      configured: preferredModel ?? null,
      current: () => chosenModel,
      pinned: () => pinned,
      async options() {
        const signedIn = await signedInProviders()
        return entries.flatMap(([id, provider]) =>
          runtime.getModels(provider).map((model) => ({ provider: id, id: model.id, signedIn: signedIn.has(provider) })))
      },
      set(id) {
        // one at a time, so the file and what turns resolve to end on the same pick when two admins switch at once
        const run = writes.then(async () => {
          const next = id ?? preferredModel ?? null
          // going back to AI_MODEL is always allowed: the dashboard says when its provider has no account
          if (id !== null) {
            const provider = providerOf(id)
            if (provider === undefined) throw new ModelChoiceError('unknown-model')
            if (!(await signedInProviders()).has(options.providers[provider])) throw new ModelChoiceError('not-signed-in')
          }
          if (choicePath !== undefined) await writeChoice(choicePath, id)
          chosenModel = next
          pinned = id !== null
          logger?.info(`assistant model set to ${next ?? 'any'}${id === null ? ' (configured)' : ''}`)
        })
        writes = run.catch(() => {})
        return run
      }
    }
  }
}
