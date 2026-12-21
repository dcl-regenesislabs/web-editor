import type { CompactionResult, Extension, FileOperations, SessionBeforeCompactEvent } from '@earendil-works/pi-coding-agent'
import { object } from '../../../contract/src/assistant.ts'
import { artBrief, readDirection, readPalette, type SceneStyle } from './scene-palette.ts'
import { recordedDesign } from './game-plan.ts'

export type CompactionPreparation = SessionBeforeCompactEvent['preparation']

export const COMPACTION_FOCUS = 'This is a Decentraland SDK7 scene built for a creator through editor tools. Keep: the creator\'s requests, ' +
  'the latest one quoted in full; the plan and which of its steps are done; every file path written or edited and what it now holds; ' +
  'the scene entity, component, prefab and asset names in use; the art direction, with every material and colour of its palette ' +
  'word for word; and every build, scene check, ui_layout or mobile_check failure that is not fixed yet, with its exact message. Preserve the latest plan_game design, ' +
  'and which of this turn\'s validation is already done (the clean build with its scene check, mobile_check, the desktop picture, any explicitly requested preview, the LOOP CHECK and whether it applied) with what each showed, ' +
  'any fix still owed, and whether the game is still playing, so none is repeated.'

const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []

// pi lists the files its own read/write/edit tools touched, and carries over only the lists of summaries it wrote itself
function editorFileOps(preparation: CompactionPreparation, branch: SessionBeforeCompactEvent['branchEntries']): FileOperations {
  const ops = { read: new Set(preparation.fileOps.read), written: new Set(preparation.fileOps.written), edited: new Set(preparation.fileOps.edited) }
  const previous = branch.filter((entry) => entry.type === 'compaction').at(-1)
  if (previous?.type === 'compaction' && object(previous.details)) {
    for (const path of strings(previous.details.readFiles)) ops.read.add(path)
    for (const path of strings(previous.details.modifiedFiles)) ops.edited.add(path)
  }
  for (const message of [...preparation.messagesToSummarize, ...preparation.turnPrefixMessages]) {
    if (message.role !== 'assistant') continue
    for (const block of message.content) {
      if (block.type !== 'toolCall' || typeof block.arguments.path !== 'string') continue
      const kind = block.name === 'read_file' ? 'read' : block.name === 'write_file' ? 'written' : block.name === 'edit_file' ? 'edited' : undefined
      if (kind !== undefined) ops[kind].add(block.arguments.path)
    }
  }
  return ops
}

/**
 * One prompt runs dozens of tool calls, so the start of the running turn is usually what gets summarized. pi
 * summarizes that part with a short prompt that takes no instructions; folded into the history it gets the
 * structured summary with the editor's focus, in one model call.
 */
function editorCompactionInput(event: SessionBeforeCompactEvent): CompactionPreparation {
  const { preparation } = event
  return {
    ...preparation, fileOps: editorFileOps(preparation, event.branchEntries), turnPrefixMessages: [], isSplitTurn: false,
    messagesToSummarize: [...preparation.messagesToSummarize, ...preparation.turnPrefixMessages]
  }
}

// Preserve exact material specifications across summaries.
function artDirection(branch: SessionBeforeCompactEvent['branchEntries']): string | undefined {
  let style: string | undefined
  const shared: SceneStyle = {}
  for (const entry of branch) {
    if (entry.type === 'message' && entry.message.role === 'toolResult' && entry.message.toolName === 'build_models' && !entry.message.isError) {
      const data: unknown = entry.message.details
      if (object(data)) {
        shared.direction = readDirection(data.direction) ?? shared.direction
        shared.palette = readPalette(data.palette) ?? shared.palette
      }
    }
    if (entry.type !== 'message' || entry.message.role !== 'assistant') continue
    for (const block of entry.message.content) {
      if (block.type !== 'toolCall' || block.name !== 'build_models') continue
      const given: unknown = block.arguments.style
      if (typeof given === 'string' && given.trim() !== '') style = given
    }
  }
  return style === undefined ? undefined : artBrief(style, shared)
}

function withArtDirection(compaction: CompactionResult, style: string | undefined): CompactionResult {
  if (style === undefined) return compaction
  return { ...compaction, summary: `${compaction.summary}\n\n<art-direction>\nThe style last given to build_models, word for word:\n${style}\n</art-direction>` }
}

// the code still to write needs the design's names and numbers as they were decided, not as a summary words them
function withDesign(compaction: CompactionResult, design: string | undefined): CompactionResult {
  if (design === undefined) return compaction
  return { ...compaction, summary: `${compaction.summary}\n\n<game-design>\nThe design recorded with plan_game, word for word:\n${design}\n</game-design>` }
}

function isCompactEvent(event: unknown): event is SessionBeforeCompactEvent {
  return object(event) && event.type === 'session_before_compact' && object(event.preparation) && Array.isArray(event.branchEntries) &&
    event.signal instanceof AbortSignal
}

// When the editor's summary fails, pi's own compaction runs instead.
export function editorCompaction(summarize: (preparation: CompactionPreparation, signal: AbortSignal) => Promise<CompactionResult>,
  logger?: { info(message: string): void }): Extension {
  const path = '<inline:editor-compaction>'
  return {
    path, resolvedPath: path, hidden: true,
    sourceInfo: { path, source: 'inline', scope: 'temporary', origin: 'top-level' },
    handlers: new Map([['session_before_compact', [async (event: unknown) => {
      if (!isCompactEvent(event)) return undefined
      try {
        const compaction = await summarize(editorCompactionInput(event), event.signal)
        return { compaction: withDesign(withArtDirection(compaction, artDirection(event.branchEntries)), recordedDesign(event.branchEntries)?.text) }
      } catch (error) {
        if (event.signal.aborted) return undefined
        logger?.info(`assistant compaction: editor summary failed, pi summarizes instead: ${error instanceof Error ? error.message : String(error)}`)
        return undefined
      }
    }]]]),
    tools: new Map(), messageRenderers: new Map(), commands: new Map(), flags: new Map(), shortcuts: new Map()
  }
}
