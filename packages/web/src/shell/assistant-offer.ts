import type { AiProviderInfo } from '@dcl-editor/contract'

export interface AssistantOffer {
  // whether this account may use the assistant; false until asked
  offered(): boolean
  // whether the current account has been asked about yet
  answered(): boolean
  probe(): Promise<void>
  start(): () => void
}

// Hidden until the service says this account may use it. Each probe asks afresh (an account change
// starts one), and only the latest one's answer counts.
export function createAssistantOffer(deps: {
  wallet: () => string | null
  providers: () => Promise<AiProviderInfo[]>
  changed: () => void
}): AssistantOffer {
  let offered = false
  let answered = false
  let latest = 0
  const probe = async (): Promise<void> => {
    const id = ++latest
    answered = false
    const now = deps.wallet() !== null && (await deps.providers()).some((provider) => provider.available)
    if (id !== latest) return
    offered = now
    answered = true
    deps.changed()
  }
  return {
    offered: () => offered,
    answered: () => answered,
    probe,
    start() {
      const retry = (): void => {
        if (answered && !offered && deps.wallet() !== null && document.visibilityState === 'visible') void probe()
      }
      document.addEventListener('visibilitychange', retry)
      window.addEventListener('online', retry)
      void probe()
      return () => {
        latest++
        document.removeEventListener('visibilitychange', retry)
        window.removeEventListener('online', retry)
      }
    }
  }
}
