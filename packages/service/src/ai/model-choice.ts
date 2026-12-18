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
  /** What the service offers, provider by provider. */
  offered(): Promise<AiProviderInfo[]>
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
  if (choicePath !== undefined) {
    const saved = await readChoice(choicePath)
    if (saved !== null && providerOf(saved) !== undefined) chosenModel = saved
    else if (saved !== null) logger?.info(`assistant model "${saved}" chosen in the dashboard is not supported; using ${chosenModel ?? 'the default'}`)
  }
  const signedIn = async (provider: string) => (await runtime.listCredentials()).some((c) => c.providerId === provider && c.type === 'oauth')

  const offered = async (): Promise<AiProviderInfo[]> => Promise.all(entries.map(async ([id, provider]) => {
    const all = runtime.getModels(provider).map((model) => model.id)
    // a configured model is the only one offered, so clients cannot pick a costlier one
    const models = chosenModel === null ? all : all.filter((model) => model === chosenModel)
    const available = await signedIn(provider) && models.length > 0
    return {
      id, label: id === 'claude' ? 'Claude' : 'Codex', available, models,
      defaultModel: models.find((model) => model === chosenModel) ?? [...models].reverse().find((m) => m.includes('opus')) ?? models[models.length - 1] ?? ''
    }
  }))

  return {
    offered,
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
      async options() {
        return Promise.all(entries.flatMap(([id, provider]) =>
          runtime.getModels(provider).map(async (model) => ({ provider: id, id: model.id, signedIn: await signedIn(provider) }))))
      },
      async set(id) {
        const next = id ?? preferredModel ?? null
        if (next !== null) {
          const provider = providerOf(next)
          if (provider === undefined) throw new ModelChoiceError('unknown-model')
          if (!await signedIn(options.providers[provider])) throw new ModelChoiceError('not-signed-in')
        }
        if (choicePath !== undefined) await writeChoice(choicePath, id)
        chosenModel = next
        logger?.info(`assistant model set to ${next ?? 'any'}${id === null ? ' (configured)' : ''}`)
      }
    }
  }
}
