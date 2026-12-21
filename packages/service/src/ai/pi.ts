import {
  compact, createAgentSession, createExtensionRuntime, ModelRuntime, SessionManager, SettingsManager
} from '@earendil-works/pi-coding-agent'
import type {
  AgentSession, CompactionResult, Extension, FileEntry, ResourceLoader, ToolDefinition
} from '@earendil-works/pi-coding-agent'
import { Type } from 'typebox'
import { ASSET_KINDS, ASSISTANT_EFFORT, ASSISTANT_MODEL, object } from '../../../contract/src/assistant.ts'
import type { AiSendParams } from '../../../contract/src/shell.ts'
import type { BrowserToolName } from '../../../contract/src/assistant.ts'
import { ASSET_ACTIONS, EDITOR_TOOL_DESCRIPTIONS, PLAYTEST_KEYS, editorToolContent, isEditorTool, type EditorToolContent } from '../../../contract/src/editor-tools.ts'
import type { AccountPool } from './accounts.ts'
import { ProviderLimited, ProviderRateLimited, ToolRefused } from './types.ts'
import type { AgentFactory, TurnClose } from './types.ts'
import { createModelSelection } from './model-choice.ts'
export { PUBLIC_MODEL } from './model-choice.ts'
import { CODE_REVIEW_PROMPT, readChecklist, runReview, type Checklist } from './code-review.ts'
import { createCodeReview, DEFAULT_CODE_REVIEW_MODE, type CodeReviewMode } from './code-review-turn.ts'
import { coordinatorPrompt } from './coordinator-prompt.ts'
export { TURN_LENGTH } from './coordinator-prompt.ts'
import { seedSetupToken } from './setup-token.ts'
import { createWalletImages, thumbnailTool } from './thumbnail.ts'
import { backgroundModules, MODULE_PROMPT, moduleTool } from './module-writer.ts'
import { CRAFT_API, REVIEW_PROMPT, REVISION_PROMPT } from './craft.ts'
import { createModelBuilds, MODEL_WRITER_PROMPT, sessionWriter } from './model-builds.ts'
import { readDirection, readPalette, type SceneStyle } from './scene-palette.ts'
import { districtDirection } from './district.ts'
import { expandLayout, GRID_RULE, PART_PLAN_DESCRIPTION, PART_PLAN_SCHEMA, partMatches, planDraft } from './prefab-plan.ts'
import { ORDER_INSTRUCTIONS } from './order-check.ts'
import { gameReview, loadedClean, validationPrompt } from './game-review.ts'
import { prepareInspection } from './model-inspection.ts'
import { mobilePreviewRequested } from './mobile-preview-request.ts'
import { layoutBeforeStop, phoneLead } from './phone-overlap.ts'
import { experiment, exposure, observations } from './measurements.ts'
import { turnTiming } from './turn-timing.ts'
import { designOf, gamePlanReceipt, GAME_PLAN_DESCRIPTION, GAME_PLAN_SCHEMA, outOfReach, recordedDesign, scopeQuote, underScope } from './game-plan.ts'
import { COMPACTION_FOCUS, editorCompaction, type CompactionPreparation } from './compaction.ts'
import { createSkillsComponent } from '../adapters/skills.ts'
import type { SkillsComponent } from '../adapters/skills.ts'

const PROVIDERS = { claude: 'anthropic', codex: 'openai-codex' } as const

/** Context size at which older messages are summarized (docs/ASSISTANT-BENCHMARK.md, "Compaction"). 400k keeps a
 * game's first build whole: at 200k a larger game summarized near its end and paused 56-76 s. A model whose window
 * is not above this plus pi's reserve, such as a 272k one, is left to pi, which summarizes near that window. */
export const DEFAULT_COMPACT_AT_TOKENS = 400_000
export const MIN_COMPACT_AT_TOKENS = 50_000
/**
 * pi re-sends the last request with a one-token reply before its 5-minute cache expires. "idle" also does it between
 * the creator's messages, for up to 30 minutes after the last one, and only while a cold rewrite would cost more than
 * the pings (pi counts on a 15% chance the creator writes before the cache expires: from about 100k tokens of context
 * at Opus prices). A closed page ends the session and its pings. "streaming" pings only while a turn runs.
 */
export const CACHE_WARMING_MODES = ['off', 'streaming', 'idle'] as const
export type CacheWarming = typeof CACHE_WARMING_MODES[number]
export const DEFAULT_CACHE_WARMING: CacheWarming = 'idle'
export const isCacheWarming = (value: string): value is CacheWarming => (CACHE_WARMING_MODES as readonly string[]).includes(value)
// the tail kept verbatim, so the files the current step works on stay as they were read
const KEEP_RECENT_TOKENS = 50_000
// pi's default reserve, for when compaction is left to pi
const PI_RESERVE_TOKENS = 16_384
// longer than the retries wait (about three minutes), so a block past it is the plan's limit, not a burst
const SHORT_BLOCK_MS = 3 * 60_000

// Credits each Claude or Codex response (its status, and Claude's plan usage in its headers) to the
// account that served it. Headers are prepared right after the credential is read, so the account handed
// out then is this request's.
function accountResponses(accounts: AccountPool): Extension {
  const path = '<inline:account-responses>'
  let issued: string | undefined
  return {
    path, resolvedPath: path, hidden: true,
    sourceInfo: { path, source: 'inline', scope: 'temporary', origin: 'top-level' },
    handlers: new Map([
      ['before_provider_headers', [async () => { issued = accounts.current() }]],
      ['after_provider_response', [async (event: unknown) => {
        if (!object(event) || !object(event.headers) || typeof event.status !== 'number') return
        accounts.responded(issued, event.status,
          Object.fromEntries(Object.entries(event.headers).filter((entry): entry is [string, string] => typeof entry[1] === 'string')))
      }]]
    ]),
    tools: new Map(), messageRenderers: new Map(), commands: new Map(), flags: new Map(), shortcuts: new Map()
  }
}

function resources(skills: SkillsComponent, extra: Extension[], cohort: ReturnType<typeof experiment>, accounts?: AccountPool): ResourceLoader {
  const prompt = coordinatorPrompt(skills.catalog, cohort)
  const extensions = { extensions: [...extra, ...accounts === undefined ? [] : [accountResponses(accounts)]], errors: [], runtime: createExtensionRuntime() }
  return {
    getExtensions: () => extensions,
    getSkills: () => ({ skills: [], diagnostics: [] }),
    getPrompts: () => ({ prompts: [], diagnostics: [] }),
    getThemes: () => ({ themes: [], diagnostics: [] }),
    getAgentsFiles: () => ({ agentsFiles: [] }),
    getSystemPrompt: () => prompt,
    getSystemPromptSource: () => undefined,
    getAppendSystemPrompt: () => [],
    getAppendSystemPromptSources: () => [],
    extendResources: () => {},
    reload: async () => {}
  }
}

// reports the assistant may answer with more builds, before the turn ends anyway
const MAX_BUILD_ROUNDS = 4

/** The code review beside a turn that writes enough scene code; the deadline and the end wait are for tests. */
export interface CodeReviewSettings { mode?: CodeReviewMode; deadlineMs?: number; endWaitMs?: number }

// one model for every turn, and no choice to make in the composer (contract/assistant.ts)
export { ASSISTANT_MODEL }

export interface PiTuning {
  /** Where the model an admin chose is kept. */
  modelChoicePath?: string
  compactAtTokens?: number
  cacheWarming?: CacheWarming
  codeReview?: CodeReviewSettings
}

/**
 * With `accounts`, Claude and Codex requests go to their accounts in turn as each reaches its limit. `compactAtTokens` 0
 * leaves compaction to pi, which waits until the model's window is nearly full. With `modelChoicePath`, a model an admin
 * chose (`models.set`) is kept there and outlives a restart, over `preferredModel` (AI_MODEL).
 */
export async function createPiFactory(authPath: string, preferredModel?: string, setupToken?: string, skills?: SkillsComponent,
  logger?: { info(message: string): void }, accounts?: AccountPool, tuning: PiTuning = {}): Promise<AgentFactory> {
  const { compactAtTokens = DEFAULT_COMPACT_AT_TOKENS, cacheWarming = DEFAULT_CACHE_WARMING, codeReview: codeReviewSettings = {} } = tuning
  const cohort = { ...experiment(process.env), review: codeReviewSettings.mode ?? DEFAULT_CODE_REVIEW_MODE, compactAtTokens, cacheWarming }
  const skillLibrary = skills ?? await createSkillsComponent()
  if (setupToken !== undefined) await seedSetupToken(authPath, setupToken)
  const runtime = await ModelRuntime.create({ authPath, credentials: accounts?.store, modelsPath: null, refreshOnCreate: false })
  for (const id of Object.values(PROVIDERS)) {
    const provider = runtime.getProvider(id)
    const oauth = provider?.auth.oauth
    if (provider !== undefined && oauth !== undefined) {
      runtime.registerNativeProvider({ ...provider, auth: { oauth: {
        ...oauth,
        refresh: (credential, signal) => {
          if (credential.setupToken === true) return Promise.reject(new Error('Rotate the expired Claude setup token and restart the service.'))
          return oauth.refresh(credential, signal)
        }
      } } })
    }
  }
  const { signedIn, providers, resolve, models } = await createModelSelection({
    runtime, providers: PROVIDERS, preferredModel, choicePath: tuning.modelChoicePath, logger
  })
  return {
    providers,
    resolve,
    models,
    // the caller resolved these (connection.ts keys the conversation on the result), so a model an admin switched
    // away from in between still runs this turn: the next one resolves again and moves the conversation
    async create(asked, call, emit, restore, images, onCompaction) {
      const params = asked.model === undefined ? await resolve(asked) : asked
      const providerId = PROVIDERS[params.provider]
      const chosen = params.model ?? ''
      const model = runtime.getModel(providerId, chosen)
      if (model === undefined) throw new Error('Unknown model')
      if (!await signedIn(providerId)) throw new Error('Provider unavailable')
      // a burst parks the account for a minute or two, which retries wait out; only a longer block is the plan's limit
      const longBlock = (): number | null => {
        const until = accounts?.blockedUntil(providerId) ?? null
        return until !== null && until - Date.now() > SHORT_BLOCK_MS ? until : null
      }
      const blocked = () => {
        const until = longBlock()
        if (until !== null) throw new ProviderLimited(Number.isFinite(until) ? new Date(until).toISOString() : null)
      }
      const label = Type.Optional(Type.String({ description: 'What you are doing now, for the creator, at most six words' }))
      const touchPoint = Type.Object({ x: Type.Number({ minimum: 0, maximum: 1 }), y: Type.Number({ minimum: 0, maximum: 1 }) })
      const playtestAction = {
        button: Type.Optional(Type.String({ minLength: 1 })),
        platform: Type.Optional(Type.Union([Type.Literal('desktop'), Type.Literal('mobile')])),
        keys: Type.Optional(Type.Array(Type.Union(PLAYTEST_KEYS.map((key) => Type.Literal(key))), { minItems: 1, maxItems: 4 })),
        durationMs: Type.Optional(Type.Number({ minimum: 0 })),
        waitFor: Type.Optional(Type.String()),
        to: Type.Optional(Type.Object({ x: Type.Number(), y: Type.Number(), z: Type.Number() })),
        ...(cohort.livePickup ? { nearest: Type.Optional(Type.Literal('collectibles')) } : {}),
        entity: Type.Optional(Type.String()),
        within: Type.Optional(Type.Number({ minimum: 0.5, maximum: 10 })),
        timeoutMs: Type.Optional(Type.Number({ minimum: 0, maximum: 60000 })),
        x: Type.Optional(Type.Number({ minimum: 0, maximum: 1 })),
        y: Type.Optional(Type.Number({ minimum: 0, maximum: 1 }))
      }
      const schema = {
        list_files: Type.Object({
          kind: Type.Optional(Type.Union([...ASSET_KINDS].map((kind) => Type.Literal(kind)))),
          match: Type.Optional(Type.String()),
          label
        }),
        search_files: Type.Object({ query: Type.String({ description: 'Literal text unless regex is true.' }), regex: Type.Optional(Type.Boolean()), match: Type.Optional(Type.String()), label }),
        read_file: Type.Object({
          path: Type.String(), offset: Type.Optional(Type.Integer({ minimum: 1 })), limit: Type.Optional(Type.Integer({ minimum: 1 })),
          query: Type.Optional(Type.String({ description: 'Literal text unless regex is true.' })), regex: Type.Optional(Type.Boolean()), label
        }),
        edit_file: Type.Object({ path: Type.String(), old: Type.String(), new: Type.String(), all: Type.Optional(Type.Boolean()), label }),
        asset_request: Type.Object({
          action: Type.Union(ASSET_ACTIONS.map((value) => Type.Literal(value))),
          query: Type.Optional(Type.String()), offset: Type.Optional(Type.Integer({ minimum: 0 })),
          path: Type.Optional(Type.String()), ref: Type.Optional(Type.String()), label
        }),
        write_file: Type.Object({ path: Type.String(), content: Type.String(), revision: Type.Union([Type.String(), Type.Null()]), label }),
        scene_request: Type.Object({ request: Type.Object({ type: Type.String() }, { additionalProperties: true }), label }),
        build: Type.Object({ label }),
        playtest: Type.Object({
          action: Type.Union(['start', 'stop', 'status', 'input', 'wait', 'walk', 'click', 'steps', 'touch'].map((value) => Type.Literal(value))),
          touches: Type.Optional(Type.Array(Type.Object({ ...touchPoint.properties, moveTo: Type.Optional(touchPoint) }), { minItems: 1, maxItems: 2 })),
          ...playtestAction,
          steps: Type.Optional(Type.Array(Type.Object({
            action: Type.Union(['start', 'stop', 'input', 'wait', 'walk', 'click', 'waitFor'].map((value) => Type.Literal(value))),
            ...playtestAction,
            hud: Type.Optional(Type.String()), path: Type.Optional(Type.String()), equals: Type.Optional(Type.Unknown()),
            changes: Type.Optional(Type.Boolean()), exists: Type.Optional(Type.Boolean()), observe: Type.Optional(Type.Boolean())
          }), { maxItems: 20 })),
          view: Type.Optional(Type.Boolean()), path: Type.Optional(Type.String()), label
        }),
        ui_layout: Type.Object({ label }),
        mobile_check: Type.Object({ label }),
        view: Type.Object({
          target: Type.Optional(Type.Union([Type.Literal('editor'), Type.Literal('mobile')])),
          openIfClosed: Type.Optional(Type.Boolean({ description: 'Only for an explicit Mobile Preview or mobile test request in the current creator message.' })),
          entity: Type.Optional(Type.String()),
          from: Type.Optional(Type.Object({ x: Type.Number(), y: Type.Number(), z: Type.Number() })),
          lookAt: Type.Optional(Type.Object({ x: Type.Number(), y: Type.Number(), z: Type.Number() })),
          label
        })
      }
      // the browser's tools are the editor tools both assistants share
      const descriptions: Record<BrowserToolName, string> = { ...EDITOR_TOOL_DESCRIPTIONS }
      if (cohort.prefabGrid) descriptions.scene_request += GRID_RULE
      if (cohort.pairLayoutStop) {
        descriptions.mobile_check +=
          ' When the next action is definitely to stop, request mobile_check and playtest {action:"stop"} together in that order in ONE reply. ' +
          'The editor runs them in order. Keep them separate if asked to stop alone or if another check needs the running game.'
      }
      const { kit: composition, studio: craftEnabled } = cohort
      const review = gameReview()
      let design = recordedDesign(restore ?? [])
      // the creator's message of the turn, for the log of what creatorScope quotes
      let request = ''
      let allowMobilePreview = false
      const colors: SceneStyle = {}
      let district: ReturnType<typeof districtDirection>
      function applyDistrict(text: string) {
        const next = districtDirection(text, logger)
        if (next) {
          district = next
          colors.palette = next.palette
          colors.direction = undefined
        }
      }
      for (const entry of restore ?? []) {
        if (!object(entry) || !object(entry.message)) continue
        const message = entry.message
        // whatever shape its answer was saved in: an earlier service put the plan's checks and model lists there
        if (message.role === 'toolResult' && message.toolName === 'plan_game' && message.isError !== true) review.plan()
        if (composition && message.role === 'toolResult' && message.toolName === 'build_models' && !message.isError && object(message.details)) {
          colors.palette = readPalette(message.details.palette) ?? colors.palette
          colors.direction = readDirection(message.details.direction) ?? colors.direction
        }
        if (composition && message.role === 'toolResult' && message.toolName === 'scene_request' && !message.isError && Array.isArray(message.content)) {
          for (const block of message.content) if (object(block) && typeof block.text === 'string' && block.text.includes('"spawnApplied"'))
            applyDistrict(block.text)
        }
        if (message.role !== 'assistant' || !Array.isArray(message.content)) continue
        for (const part of message.content) {
          if (object(part) && part.type === 'toolCall' && part.name === 'read_skill' && object(part.arguments) && typeof part.arguments.path === 'string') review.skill(part.arguments.path)
        }
      }
      const observedCall: typeof call = async (name, args, signal, options) => {
        let text = ''
        let refused = false
        let failure: string | undefined
        try {
          text = await call(name, args, signal, options)
          return text
        } catch (error) {
          // unlike a call that failed, one a closing turn refused never reached the editor: it changed nothing to validate
          refused = error instanceof ToolRefused
          failure = error instanceof Error ? error.message : String(error)
          throw error
        } finally {
          if (!refused) {
            if (name === 'playtest') {
              measures.walkChecks(args, text)
              measures.clickChecks(args, text, failure !== undefined)
            }
            if (name === 'scene_request') measures.fieldPlacements(args, text, failure !== undefined)
            review.saw(name, args, text, failure)
            codeReview.saw(name, args, text, failure)
          }
        }
      }
      let current: AgentSession | undefined
      let acceptingBuilds = false
      // the coordinator's own replies only: session stats also hold compaction summaries
      const own = { calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
      const timing = turnTiming(() => ({ ...own }))
      let measures = observations()
      let preparePhoneAt: string | undefined
      let layoutOnlyAt: string | undefined
      const builds = createModelBuilds({
        fieldLayout: {
          enabled: cohort.fieldLayout,
          observe(sent) {
            measures.add('field.briefEligible')
            if (sent) measures.add('field.briefSent')
          }
        },
        earlyModelView: cohort.earlyModelView,
        onQueued() {
          timing.modelQueued()
          const { add } = measures
          add('models.queued')
          return result => {
            add(result.ok ? 'models.succeeded' : 'models.failed')
            add('models.attempts', result.attempts)
            add('models.ms', result.ms)
          }
        },
        composition, colors, displayDraft: craftEnabled && cohort.fastModels,
        write: sessionWriter(runtime, model, () => current, craftEnabled ? MODEL_WRITER_PROMPT + '\n\n' + CRAFT_API : MODEL_WRITER_PROMPT,
          craftEnabled && cohort.fastModels ? 'low' : ASSISTANT_EFFORT),
        ...(craftEnabled ? { review: sessionWriter(runtime, model, () => current, REVIEW_PROMPT) } : {}),
        ...(craftEnabled && cohort.fastModels ? { revise: sessionWriter(runtime, model, () => current, REVISION_PROMPT) } : {}),
        call: observedCall, logger, canStart: () => acceptingBuilds,
        design: () => district ? {
          ...design,
          look: [design?.look, district.look].filter(Boolean).join(' '),
          place: design?.place
            ? district.place + '\nUse this gameplay camera and approach for individual pieces, including their readable faces:\n' + design.place
            : district.place
        } : design
      })
      const modules = composition ? backgroundModules(moduleTool({
        moduleApi: cohort.moduleApi,
        onReference: ref => {
          measures.add('runtime.' + ref.mode)
          measures.add('runtime.originalChars', ref.originalChars)
          measures.add('runtime.sentChars', ref.sentChars)
        },
        onStarted: (files, at) => measures.modulesStarted(files, at),
        design: () => design, call: observedCall, slot: builds.slot, charge: builds.charge, logger,
        write: sessionWriter(runtime, model, () => current, MODULE_PROMPT,
          cohort.fastCoordinator ? 'low' : ASSISTANT_EFFORT)
      })) : undefined
      const tools: ToolDefinition[] = (Object.keys(schema) as BrowserToolName[]).map((name) => ({
        name, label: name, description: descriptions[name], parameters: schema[name],
        execute: async (id, args, signal) => {
          if (!object(args)) throw new Error('Invalid tool arguments')
          if (!allowMobilePreview && ((name === 'view' && (args.target === 'mobile' || args.openIfClosed === true)) ||
            (name === 'playtest' && args.action === 'touch'))) {
            measures.add('view.previewBlocked')
            throw new Error('Mobile Preview needs an explicit request this turn. Use the editor view and mobile_check for normal validation.')
          }
          // what looks at the scene sees the models, not the stand-ins their builds are still replacing
          await timing.wait(name + ':modules', modules?.before(name, args))
          const inspect = await prepareInspection(name, args, builds, timing, measures, signal)
          const request = name === 'build' ? {
            ...args, modelBuilds: builds.status(), written: review.written(),
            ...(composition && craftEnabled ? { reviewArt: true } : {}),
            ...(composition && (design || district) ? { reviewMotion: true } : {})
          } : composition && craftEnabled && name === 'view' ? { ...args, compareFrames: true }
            : composition && name === 'scene_request' ? { ...args, request: expandLayout(args.request, design, cohort.prefabGrid) } : args
          const ranAt = Date.now()
          let text = ''
          let reached = true
          try {
            const preparePhone = allowMobilePreview && preparePhoneAt !== undefined && id === preparePhoneAt &&
              (name === 'playtest' || (name === 'view' && cohort.phoneOverlap === 'all'))
            if (preparePhone) measures.add('view.mobileOverlapRequested')
            const layoutOnly = name === 'mobile_check' && layoutOnlyAt !== undefined && id === layoutOnlyAt
            if (layoutOnly) measures.add('mobile.layoutOnlyRequested')
            const sent = { ...request,
              ...(name === 'view' && !allowMobilePreview && args.target === undefined ? { target: 'editor' } : {}),
              ...(preparePhone || 'preparePhone' in request ? { preparePhone } : {}),
              ...(layoutOnly || 'layoutOnly' in request ? { layoutOnly } : {})
            }
            text = await observedCall(name, sent, signal)
          } catch (error) {
            // a closing turn refused it before the editor saw it: no check ran
            reached = !(error instanceof ToolRefused)
            throw error
          } finally {
            if (reached) timing.ran(name, Date.now() - ranAt, name === 'build' && loadedClean(text))
          }
          if (composition && name === 'scene_request' && object(request.request) && request.request.district !== undefined)
            applyDistrict(text)
          if (name === 'scene_request') builds.observeExport(request.request, text)
          const content = isEditorTool(name) ? editorToolContent(name, text) : [{ type: 'text' as const, text }]
          if (inspect(content)) review.standIns()
          const report = builds.takeReport(content)
          const written = modules?.takeReport()
          if (written) content.push({ type: 'text', text: written })
          const notes = codeReview.takeReport()
          const reported = report === null ? content : [...content, ...report.content]
          return { content: notes === null ? reported : [...reported, { type: 'text' as const, text: notes }], details: {} }
        }
      }))
      tools.push(builds.tool)
      if (modules) tools.push(modules.tool)
      const draft = composition ? planDraft(logger) : undefined
      tools.push({
        prepareArguments: draft?.prepare,
        name: 'plan_game', label: 'Record game design', description: composition ? PART_PLAN_DESCRIPTION : GAME_PLAN_DESCRIPTION, parameters: composition ? PART_PLAN_SCHEMA : GAME_PLAN_SCHEMA,
        execute: async (id, args, signal, update, context) => {
          // a design copies the creator's own words: the log keeps its metadata, never those words
          const quote = scopeQuote(args, request)
          logger?.info(`assistant game plan chars=${JSON.stringify(args).length}${object(args) && args.reach !== undefined ? ' reach' : ''}` +
            (quote === undefined ? '' : ` creatorScope quote=${quote}`))
          if (composition && object(args)) {
            const { models, modules, ...designFields } = args
            const chars = (part: unknown) => JSON.stringify(part)?.length ?? 0
            logger?.info('assistant plan sections design=' + chars(designFields) + ' models=' + chars(models) +
              ' modules=' + chars(modules) + ' contract=' + (object(modules) ? chars(modules.contract) : 0))
          }
          // a revision keeps the size of the game it revises
          const scope = design === undefined ? underScope(args, composition) : undefined
          const short = scope ?? outOfReach(args)
          if (short !== undefined) {
            measures.add(scope ? 'plan.scopeRejected' : 'plan.scoreRejected')
            logger?.info('assistant plan rejected reason=' + (scope ? 'scope' : 'score'))
            throw new Error(short)
          }
          const planned = designOf(args)
          const jobs = modules && object(args) ? args.modules : undefined
          const models = composition && object(args) ? args.models : undefined
          if ((jobs !== undefined || models !== undefined) && !planned) throw Error('Supply the complete design before starting new files.')
          // a refused module launch leaves no design behind, or the retry would skip the scope floor
          if (modules && jobs !== undefined) modules.check(jobs)
          const orders = object(args) && args.orderService === true
          review.plan(orders)
          design = planned ?? design
          let next = composition && jobs === undefined
            ? '\nUse the selected prefabs for the rules they own. Only call write_modules for uncovered rules after reading their dependencies.' : ''
          if (modules && jobs !== undefined) {
            const started = await modules.tool.execute(id, jobs, signal, update, context)
            next = '\n' + started.content.flatMap(item => item.type === 'text' ? [item.text] : []).join(' ') +
              ' Do not submit those files again. Continue with independent work.'
          }
          if (models !== undefined) {
            try {
              const started = await builds.tool.execute(id, { models, style: '' }, signal, update, context)
              next += '\n' + started.content.flatMap(item => item.type === 'text' ? [item.text] : []).join(' ')
            } catch (error) {
              if (signal?.aborted || error instanceof ToolRefused) throw error
              next += '\nModel order failed. Check placements before retrying only missing art with build_models. ' +
                (error instanceof Error ? error.message : '')
            }
          }
          let matches = ''
          if (composition) {
            try {
              matches = await partMatches(args, observedCall, signal)
            } catch (error) {
              if (signal?.aborted || error instanceof ToolRefused) throw error
              matches = '\nCatalog lookup failed. Use search_prefabs to retry.'
            }
          }
          if (orders) next += '\nKitchen LOOP CHECK. ' + ORDER_INSTRUCTIONS +
            ' Expose game.state.kitchen with orders [{id}], score, served and lastServedId. Include the order id only after a successful serve.'
          const details = object(args) && args.retry === true && composition ? { resolvedPlan: args } : {}
          return { content: [{ type: 'text', text: gamePlanReceipt(design) + matches + next }], details }
        }
      })
      tools.push({
        name: 'read_skill', label: 'Read SDK skill',
        description: 'Read bundled Decentraland SDK guidance or references. Paths are relative to the skill library, not the project. Follow nextOffset for more; query searches a document and returns matching lines with offsets.',
        parameters: Type.Object({ path: Type.String(), offset: Type.Optional(Type.Integer({ minimum: 0 })), query: Type.Optional(Type.String({ description: 'Literal text, not a regular expression. Omit to read the guide.' })) }),
        execute: async (_id, args) => {
          if (!object(args) || typeof args.path !== 'string' ||
            (args.offset !== undefined && typeof args.offset !== 'number') ||
            (args.query !== undefined && typeof args.query !== 'string')) throw new Error('Invalid skill arguments')
          // the browser steps are logged by the connection; this one never reaches the browser
          logger?.info(`assistant skill read path=${args.path}${args.query === undefined ? '' : ` query=${JSON.stringify(args.query)}`}`)
          const text = skillLibrary.read(args.path, args.offset, args.query, cohort.skillMissIndex ? 'index' : 'page')
          review.skill(args.path)
          return { content: [{ type: 'text', text }], details: {} }
        }
      })
      tools.push(thumbnailTool(call, images ?? createWalletImages(undefined, undefined, 0)))
      const reviewer = sessionWriter(runtime, model, () => current, CODE_REVIEW_PROMPT)
      let checklist: Promise<Checklist> | undefined
      const readOnce = (): Promise<Checklist> => checklist ??= readChecklist().catch((error: unknown) => {
        checklist = undefined
        throw error
      })
      const codeReview = createCodeReview({
        mode: codeReviewSettings.mode ?? DEFAULT_CODE_REVIEW_MODE, checklist: readOnce, call, apply: observedCall, slot: builds.slot, logger,
        // its own scope: the account it draws is not the one the turn's requests stay on
        write: (turns, signal) => accounts !== undefined ? accounts.scope(() => reviewer(turns, signal)) : reviewer(turns, signal),
        blocked: () => accounts?.blockedUntil(providerId) != null,
        deadlineMs: codeReviewSettings.deadlineMs, endWaitMs: codeReviewSettings.endWaitMs
      })
      if (codeReview.tool !== undefined) tools.push(codeReview.tool)
      let turn: TurnClose | undefined
      // numbers the assistant's messages: a closing turn counts those that ask for tools, however many each asks for
      let asking = 0
      // asked first, so a closing turn's tool neither waits for the model builds nor runs where it never reaches the browser
      const admitted: ToolDefinition[] = tools.map((tool) => ({ ...tool, execute: async (id, args, signal, onUpdate, context) => {
        turn?.admit(tool.name, asking)
        return tool.execute(id, args, signal, onUpdate, context)
      } }))
      const sessionManager = SessionManager.inMemory(undefined, undefined, restore as FileEntry[] | undefined)
      // pi compacts once the context passes the window minus the reserve, also between the tool calls of one prompt
      // (prepareNextTurn). Rare and large, so the prompt cache is rebuilt once per compaction, not on every call.
      const early = compactAtTokens > 0 && model.contextWindow - compactAtTokens > PI_RESERVE_TOKENS
      const settingsManager = SettingsManager.inMemory({
        // pi retries the failed request itself, reading the credential again: after a 429 that is the next account
        // a rate limit lifts within minutes: 2 s doubling to a 60 s cap waits about three minutes before giving up
        retry: { enabled: true, maxRetries: 7, baseDelayMs: 2000, provider: { maxRetries: 0 } }, defaultThinkingLevel: composition && cohort.fastCoordinator ? 'low' : ASSISTANT_EFFORT,
        cacheWarming,
        ...early ? {
          compaction: {
            enabled: true, reserveTokens: model.contextWindow - compactAtTokens,
            keepRecentTokens: Math.min(KEEP_RECENT_TOKENS, Math.floor(compactAtTokens / 2))
          }
        } : {}
      })
      const summarize = async (preparation: CompactionPreparation, signal: AbortSignal): Promise<CompactionResult> => {
        if (current === undefined) throw new Error('No assistant session yet')
        const auth = await runtime.getAuth(model, { signal })
        const headers = auth?.auth.headers === undefined ? undefined : Object.fromEntries(Object.entries(auth.auth.headers)
          .filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
        const baseUrl = auth?.auth.baseUrl
        return compact(preparation, baseUrl === undefined ? model : { ...model, baseUrl }, auth?.auth.apiKey, headers,
          COMPACTION_FOCUS, signal, current.thinkingLevel, current.agent.streamFunction, auth?.env, settingsManager.getRetrySettings())
      }
      const resourceLoader = resources(skillLibrary, [editorCompaction(summarize, logger)], cohort, accounts)
      const fixed = exposure(resourceLoader.getSystemPrompt() ?? '', tools)
      const { session } = await createAgentSession({
        modelRuntime: runtime, model,
        resourceLoader,
        sessionManager, settingsManager, tools: tools.map((tool) => tool.name), customTools: admitted
      })
      current = session
      if (session.getActiveToolNames().some((name) => !tools.some((tool) => tool.name === name))) {
        session.dispose()
        throw new Error('Unexpected assistant tool')
      }
      // usage already counted: a restored conversation was paid for when it ran. The session log only
      // grows (a compaction entry carries its summary call's usage), so deltas never count a call twice.
      const baseline = session.getSessionStats()
      let counted = { cost: baseline.cost, ...baseline.tokens }
      let calls = 0
      let unreported = 0
      let responseModel: string | undefined
      let emittedText = false
      let retryCancelled = false
      let separator = false
      let compactingSince = 0
      let turnStart: number | undefined
      let messageStart: number | undefined
      session.subscribe((event) => {
        if (event.type === 'turn_start') {
          timing.calling()
          turnStart = Date.now()
          messageStart = undefined
        }
        if (event.type === 'compaction_start') compactingSince = Date.now()
        if (event.type === 'compaction_end' && !event.aborted) {
          const result = event.result
          // a summary that failed recorded no usage
          if (result !== undefined) {
            calls++
            if (result.usage === undefined || result.usage.totalTokens === 0) unreported++
          }
          if (result === undefined && event.errorMessage !== undefined) logger?.info(`assistant compaction failed: ${event.errorMessage}`)
          onCompaction?.({
            ms: Date.now() - compactingSince, ok: result !== undefined, tokensBefore: result?.tokensBefore, tokensAfter: result?.estimatedTokensAfter,
            summaryChars: result?.summary.length ?? 0
          })
        }
        // a retry only helps when an account frees up soon; pi arms the retry's abort just after this event
        if (event.type === 'auto_retry_start' && longBlock() !== null) {
          retryCancelled = true
          queueMicrotask(() => session.abortRetry())
        }
        if (event.type === 'message_end') measures.observe(event.message, Date.now())
        if (event.type === 'message_end' && event.message.role === 'toolResult' && event.message.toolName === 'plan_game' && event.message.isError) {
          const validation = event.message.content.some(part => part.type === 'text' && part.text.includes('Validation failed'))
          logger?.info('assistant plan error stage=' + (validation ? 'schema' : 'execution'))
        }
        if (event.type === 'message_end' && event.message.role === 'assistant') {
          const callsInMessage = event.message.content.filter(part => part.type === 'toolCall')
          preparePhoneAt = !allowMobilePreview || cohort.phoneOverlap === 'off' ? undefined : phoneLead(callsInMessage)
          layoutOnlyAt = cohort.fastLayout ? layoutBeforeStop(callsInMessage) : undefined
          if (event.message.stopReason === 'error') logger?.info(`assistant provider error: ${event.message.errorMessage ?? 'unknown'}`)
          if (composition && messageStart !== undefined) {
            const start = turnStart ?? messageStart
            const toolsUsed = event.message.content.filter(p => p.type === 'toolCall').length
            logger?.info(`assistant coordinator ms=${Date.now() - start} output=${event.message.usage.output} tools=${toolsUsed} wait_ms=${messageStart - start}`)
            turnStart = messageStart = undefined
          }
          asking++
          calls++
          const spent = event.message.usage
          own.calls++
          own.input += spent.input
          own.output += spent.output
          own.cacheRead += spent.cacheRead
          own.cacheWrite += spent.cacheWrite
          timing.called(event.message.content.flatMap(part => part.type === 'toolCall' ? [{ name: part.name, arguments: part.arguments }] : []), spent,
            event.message.stopReason === 'error' || event.message.stopReason === 'aborted')
          if (event.message.usage.totalTokens === 0) unreported++
          responseModel = event.message.responseModel ?? event.message.model
        }
        if (event.type === 'message_start' && event.message.role === 'assistant') {
          messageStart = Date.now()
          separator = emittedText
        }
        if (event.type === 'message_update' && event.assistantMessageEvent.type === 'text_delta') {
          const delta = event.assistantMessageEvent.delta
          if (delta === '') return
          emit({ text: `${separator ? '\n\n' : ''}${delta}` })
          emittedText = true
          separator = false
        }
      })
      return {
        async prompt(next: AiSendParams, close?: TurnClose) {
          blocked()
          turn = close
          request = next.text
          allowMobilePreview = mobilePreviewRequested(request)
          emittedText = false
          separator = false
          draft?.reset()
          review.begin()
          timing.begin()
          measures = observations(Date.now())
          responseModel = undefined
          measures.add(allowMobilePreview ? 'view.previewRequested' : 'view.previewOff')
          measures.add('prompt.chars', next.text.length)
          measures.add('context.chars', next.context?.length ?? 0)
          if (next.context?.includes('\n[Terrain] Blank ground ')) measures.add('context.blankGround')
          measures.add('prompt.images', next.images?.length ?? 0)
          if (review.trigger()) measures.add('validation.inherited')
          codeReview.begin(close?.signal)
          const images = next.images?.map((image) => {
            const match = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(image.dataUrl)
            if (match === null) throw new Error('Invalid image')
            return { type: 'image' as const, mimeType: match[1], data: match[2] }
          })
          retryCancelled = false
          // a closing turn refuses the writers' calls: what they still write could not be placed
          const stopBuilds = () => { modules?.abort(); builds.abort() }
          const notDone = () => {
            const missing = review.missing().map((name) => {
              const why = review.cannot(name)
              return why === undefined ? name : `${name} (${why})`
            })
            if (missing.length > 0) emit({ text: `\n\nNot done this turn: ${missing.join('; ')}.` })
            const unfixed = codeReview.unfixed()
            if (unfixed !== null) emit({ text: `\n\n${unfixed}` })
          }
          const run = async () => {
            builds.resetImages(images)
            acceptingBuilds = true
            close?.signal.addEventListener('abort', stopBuilds, { once: true })
            try {
              await session.prompt(`${next.context ?? ''}\n\n${next.text}`, { images })
              let buildRounds = 0
              let sentBack = false
              for (;;) {
                await timing.wait('reply', Promise.all([builds.settled(), modules?.settled()]))
                const ended = session.messages.at(-1)
                if (ended?.role !== 'assistant' || ended.stopReason !== 'stop') break
                // a turn at its limit ends with this reply: nothing sends the assistant back to work
                if (close?.signal.aborted === true) {
                  // the line on what was not done adds to a reply; alone it would pass for one
                  if (ended.content.some(part => part.type === 'text' && part.text.trim() !== '')) notDone()
                  break
                }
                const followUps: string[] = []
                const written = modules?.takeReport()
                if (written) followUps.push(written)
                const previews: Extract<EditorToolContent, { type: 'image' }>[] = []
                const report = builds.takeReport()
                if (report !== null) {
                  followUps.push(report.content.filter(part => part.type === 'text').map(part => part.text).join('\n'))
                  previews.push(...report.content.filter(part => part.type === 'image'))
                  buildRounds++
                  acceptingBuilds = buildRounds < MAX_BUILD_ROUNDS
                }
                // what the editor already answered it cannot give this turn is not asked for again
                const missing = review.missing().filter(name => review.cannot(name) === undefined)
                let asked = false
                // once a turn: after it the reply stands, with a line on what was not done
                if (missing.length > 0 && !sentBack) {
                  measures.add('validation.recovery')
                  for (const key of missing) measures.add('recovery.' + key)
                  sentBack = asked = true
                  followUps.push(validationPrompt(missing, review.playing()))
                  timing.recover()
                  close?.sentBack()
                }
                const ask = await codeReview.atTurnEnd(followUps.length > 0)
                if (ask !== null) {
                  asked = true
                  followUps.push(ask)
                  close?.sentBack()
                }
                if (followUps.length === 0) {
                  notDone()
                  break
                }
                timing.followUp(asked)
                await session.prompt(followUps.join('\n\n'), { images: previews })
              }
            } finally {
              codeReview.end()
              close?.signal.removeEventListener('abort', stopBuilds)
              acceptingBuilds = false
              modules?.abort()
              await timing.wait('reply', Promise.all([builds.settled(), modules?.settled()]))
              modules?.takeReport()
              builds.takeReport()
              builds.resetImages()
            }
          }
          await (accounts !== undefined ? accounts.scope(run) : run())
          const last = session.messages.at(-1)
          // a cancelled retry leaves the failed reply out of the messages
          const failed = last?.role === 'assistant' && (last.stopReason === 'error' || last.stopReason === 'aborted')
          if (retryCancelled || failed) {
            if (retryCancelled || last?.role === 'assistant' && last.stopReason === 'error') blocked()
            if (last?.role === 'assistant' && /^429\b|"rate_limit_error"/.test(last.errorMessage ?? '')) throw new ProviderRateLimited()
            throw new Error('The model did not complete this turn.')
          }
        },
        takeUsage() {
          const stats = session.getSessionStats()
          const next = { cost: stats.cost, ...stats.tokens }
          const delta = (key: 'input' | 'output' | 'cacheRead' | 'cacheWrite') => Math.max(0, next[key] - counted[key])
          const builders = builds.takeUsage()
          const reading = codeReview.takeUsage()
          const writers = {
            cost: builders.cost + reading.cost, input: builders.input + reading.input, output: builders.output + reading.output,
            cacheRead: builders.cacheRead + reading.cacheRead, cacheWrite: builders.cacheWrite + reading.cacheWrite, calls: builders.calls + reading.calls
          }
          const usage = {
            cost: Math.max(0, next.cost - counted.cost) + writers.cost,
            tokens: {
              input: delta('input') + writers.input, output: delta('output') + writers.output,
              cacheRead: delta('cacheRead') + writers.cacheRead, cacheWrite: delta('cacheWrite') + writers.cacheWrite
            },
            calls: calls + writers.calls, unreported: unreported + reading.unreported, responseModel
          }
          counted = next
          calls = 0
          unreported = 0
          return usage
        },
        model: chosen,
        takeReview: () => codeReview.takeRecord(),
        takeTiming: () => {
          const result = timing.take()
          if (result === undefined) return
          for (const [name, count] of Object.entries(review.deliveryMetrics())) measures.add(name, count)
          if (review.needsValidation()) measures.add('validation.required')
          measures.add('validation.trigger.' + (review.trigger() ?? 'none'))
          const missing = review.missing()
          measures.add('validation.outstanding', missing.length)
          for (const key of missing) {
            measures.add('missing.' + key)
            if (review.cannot(key) !== undefined) measures.add('validation.unavailable')
          }
          result.measurements = { schema: 1, cohort, exposure: fixed, counts: measures.finish() }
          return result
        },
        review: (input, signal) => {
          const run = () => runReview({ write: reviewer, checklist: readOnce, input, signal, limited: () => accounts?.blockedUntil(providerId) != null })
          return accounts !== undefined ? accounts.scope(run) : run()
        },
        abort: () => {
          modules?.abort()
          builds.abort()
          codeReview.stop()
          return session.abort()
        },
        dispose: () => {
          modules?.abort()
          builds.abort()
          codeReview.stop()
          session.dispose()
        },
        snapshot: () => {
          const header = sessionManager.getHeader()
          return header === null ? sessionManager.getEntries() : [header, ...sessionManager.getEntries()]
        }
      }
    }
  }
}
