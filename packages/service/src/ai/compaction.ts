import type { CompactionResult, Extension, FileOperations, SessionBeforeCompactEvent } from '@earendil-works/pi-coding-agent'
import { object } from '../../../contract/src/assistant.ts'
import { artBrief, readDirection, readPalette, updateEnvironment, type SceneStyle } from './scene-palette.ts'
import { recordedDesign } from './game-plan.ts'

export type CompactionPreparation = SessionBeforeCompactEvent['preparation']

export const COMPACTION_FOCUS = 'This is a Decentraland SDK7 scene built for a creator through editor tools. Keep: the creator\'s requests, ' +
  'the latest one quoted in full; the plan and which of its steps are done; every file path written or edited and what it now holds; ' +
  'the scene entity, component, prefab and asset names in use; the art direction, with every material and colour of its palette ' +
  'word for word, the latest plan_game design, unresolved build and scene errors with exact messages, ' +
  'and which changes the latest clean build already covers.'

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
    if (entry.type === 'message' && entry.message.role === 'toolResult' && !entry.message.isError) {
      const data: unknown = entry.message.details
      if (!object(data)) continue
      if (entry.message.toolName === 'scene_request') updateEnvironment(shared, data.environment)
      if (entry.message.toolName === 'plan_game' && typeof data.world === 'string') {
        shared.light = undefined
        shared.surfaces = undefined
      }
      if (entry.message.toolName === 'build_models' || entry.message.toolName === 'plan_game') {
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
  if (!style && !shared.surfaces && !shared.light) return
  return artBrief(style ?? '', shared)
}

function withArtDirection(compaction: CompactionResult, style: string | undefined): CompactionResult {
  if (style === undefined) return compaction
  return { ...compaction, summary: `${compaction.summary}\n\n<art-direction>\nCurrent art direction and applied environment.\n${style}\n</art-direction>` }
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
        return { compaction: withArtDirection(withDesign(compaction, recordedDesign(event.branchEntries)?.text), artDirection(event.branchEntries)) }
      } catch (error) {
        if (event.signal.aborted) return undefined
        logger?.info(`assistant compaction: editor summary failed, pi summarizes instead: ${error instanceof Error ? error.message : String(error)}`)
        return undefined
      }
    }]]]),
    tools: new Map(), messageRenderers: new Map(), commands: new Map(), flags: new Map(), shortcuts: new Map()
  }
}
