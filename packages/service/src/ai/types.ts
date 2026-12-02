import type { AiEvent, AiProviderInfo, AiSendParams } from '../../../contract/src/shell.ts'
import type { BrowserToolName } from '../../../contract/src/assistant.ts'
import type { WalletImages } from './thumbnail.ts'

/**
 * The limit a turn reached: what it may read of tool results, how long it may run, or how long it may go on once its
 * assistant, having said it was done, was sent back for evidence the game lacks or for the look review.
 */
export type TurnLimit = 'reading' | 'time' | 'review'

/** A turn that reaches a limit closes: no more tools run, and it ends with the reply the assistant writes next. */
export interface TurnClose {
  /** Aborted when the turn starts closing. From then nothing may send the assistant back to work. */
  signal: AbortSignal
  /**
   * Called for each tool the assistant asks for, with the number of its message that asks. Throws ToolRefused once the
   * turn is closing, and stops the turn when the assistant, told so, goes on sending messages that ask for tools.
   */
  admit(tool: string, message: number): void
  /** Called each time the assistant is sent back for evidence its game lacks or for the look review. The first starts the time the turn has left. */
  sentBack(): void
}

/** Answers a tool that did not run because its turn is closing. */
export class ToolRefused extends Error {}

export interface AssistantAgent {
  /** The model id the agent was created with. */
  readonly model?: string
  prompt(params: AiSendParams, close?: TurnClose): Promise<void>
  abort(): Promise<void>
  dispose(): void
  /** Model calls since the last take, including compaction. */
  takeUsage(): TurnUsage
  /** What the model remembers so far, for `create` to start from again. */
  snapshot(): unknown[]
}

export interface TurnUsage {
  /** Priced at the model's API rates, for the service's internal allowance. */
  cost: number
  /** Provider-reported tokens; absent from an agent that cannot report them. */
  tokens?: { input: number; output: number; cacheRead: number; cacheWrite: number }
  /** Model calls that ended, and how many of them ended without a usage report. */
  calls?: number
  unreported?: number
  /** The model the provider last answered as. */
  responseModel?: string
}

/** Every Claude account the service holds is at its plan's limit. */
export class ProviderLimited extends Error {
  /** When the first one frees up; null when none will on its own. */
  readonly until: string | null
  constructor(until: string | null) {
    super('Provider limited')
    this.until = until
  }
}

/** The agent summarized older messages to keep its context small. */
export interface CompactionStep {
  ms: number
  ok: boolean
  /** Estimated context tokens before and after; absent when the summary failed. */
  tokensBefore?: number
  tokensAfter?: number
  summaryChars: number
}

export interface BrowserCallOptions {
  /** The result goes to a model writer: of it only a failure and a preview picture count against what a turn may read. */
  writerOnly?: boolean
}

export type BrowserCall = (tool: BrowserToolName, args: Record<string, unknown>, signal?: AbortSignal, options?: BrowserCallOptions) => Promise<string>

export interface AgentFactory {
  providers(): Promise<AiProviderInfo[]>
  create(
    params: AiSendParams,
    call: BrowserCall,
    emit: (event: Pick<Extract<AiEvent, { kind: 'text' }>, 'text'>) => void,
    restore?: unknown[],
    images?: WalletImages,
    onCompaction?: (step: CompactionStep) => void
  ): Promise<AssistantAgent>
}

export interface AssistantService {
  handle(request: Request, path: string, wallet: string, client?: string): Promise<Response>
}
