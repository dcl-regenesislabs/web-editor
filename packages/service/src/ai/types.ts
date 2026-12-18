import type { AiEvent, AiProvider, AiProviderInfo, AiSendParams } from '../../../contract/src/shell.ts'
import type { BrowserToolName } from '../../../contract/src/assistant.ts'
import type { WalletImages } from './thumbnail.ts'
import type { ReviewInput, ReviewRun } from './code-review.ts'
import type { ReviewRecord } from './code-review-turn.ts'
import type { TurnTiming } from './turn-timing.ts'

/**
 * The limit a turn reached: what it may read of tool results, how long it may run, or how long it may go on once its
 * assistant, having said it was done, was sent back for the validation its changes lack.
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
  /** Called when the assistant is sent back, once a turn, for the validation its changes lack. It starts the time the turn has left. */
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
  /** One reading of the game's code by the conversation's model, outside the conversation. It never rejects. */
  review?(input: ReviewInput, signal: AbortSignal): Promise<ReviewRun>
  /** What the code review beside the last turn did, once. */
  takeReview?(): ReviewRecord | undefined
  /** Where the last turn's time went, once. */
  takeTiming?(): TurnTiming | undefined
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

/** The provider refused the turn for its rate limit, which lifts on its own within minutes. */
export class ProviderRateLimited extends Error {
  constructor() { super('Provider rate limited') }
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
  /**
   * reviewer: a read for the code review, which is no step of the assistant's: it has a short limit of its own, and
   * timing out neither pauses the turn nor counts as a failed call. apply: an edit the assistant asked the review to send.
   */
  by?: 'reviewer' | 'apply'
}

export type BrowserCall = (tool: BrowserToolName, args: Record<string, unknown>, signal?: AbortSignal, options?: BrowserCallOptions) => Promise<string>

/** A model the service can run, and whether its provider is signed in there. */
export interface ModelOption {
  provider: AiProvider
  id: string
  signedIn: boolean
}

export class ModelChoiceError extends Error {
  readonly code: 'unknown-model' | 'not-signed-in'
  constructor(code: 'unknown-model' | 'not-signed-in') {
    super(code)
    this.code = code
  }
}

/** The one model every turn runs on, which admins change from the dashboard. */
export interface ModelChoice {
  /** null: no model is pinned, and each provider offers all of its own. */
  current(): string | null
  /** AI_MODEL (or the built-in default): what clearing the choice goes back to. */
  readonly configured: string | null
  /** An admin's pick is in force, so a later AI_MODEL change does not apply until it is cleared. */
  pinned(): boolean
  options(): Promise<ModelOption[]>
  /** null goes back to `configured`. The next turn of every conversation runs on it. */
  set(id: string | null): Promise<void>
}

export interface AgentFactory {
  /** What the creator's page is told it can use. */
  providers(): Promise<AiProviderInfo[]>
  /** The provider and model a turn runs on: what it asked for only while the service offers it. `create` takes the result as is. */
  resolve?(params: AiSendParams): Promise<AiSendParams>
  models?: ModelChoice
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
