import { isIPv4 } from 'node:net'
import { openaiCodexProvider } from '@earendil-works/pi-ai/providers/openai-codex'

const codex = openaiCodexProvider()

export function codexModel(id) {
  if (typeof id !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/.test(id) ||
      !codex.getModels().some(model => model.id === id && model.api === 'openai-codex-responses')) {
    throw new Error('Expected a supported Codex model')
  }
  return id
}

export function relayDescriptor(value) {
  const { endpoint, ticket } = value ?? {}
  const url = typeof endpoint === 'string' ? URL.parse(endpoint) : null
  if (!url || !isIPv4(url.hostname) || !/^(?:10\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.168\.)/.test(url.hostname) ||
      !url.port || url.port === '0' || endpoint !== `http://${url.hostname}:${url.port}/responses` ||
      typeof ticket !== 'string' || !/^[0-9a-f]{64}$/.test(ticket) || Object.keys(value).length !== 2) {
    throw new Error('Invalid benchmark relay')
  }
  return { endpoint, ticket }
}

export function readRelay(input) {
  try {
    return relayDescriptor(JSON.parse(input))
  } catch {
    throw new Error('Invalid benchmark relay')
  }
}
