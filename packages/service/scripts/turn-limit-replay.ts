// What recorded turns count against a turn's reading limit (connection.ts), as the service counted them when every
// result counted its whole text, and as it counts them now:
//   node packages/service/scripts/turn-limit-replay.ts <folder>...
// A folder holds one recording: turns.jsonl and session.jsonl.
import { readFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import { isEditorTool, type EditorToolContent } from '../../contract/src/editor-tools.ts'
import { parseJsonLines, parseTurns } from '../src/ai/bench-counts.ts'
import { countedChars, MAX_TURN_RESULT_CHARS, TURN_PICTURE_CHARS, TURN_PICTURE_PLAIN_CHARS } from '../src/ai/connection.ts'

// the largest result the service accepts, and the size its step logs for the result that passed the limit
const MAX_RESULT_CHARS = 600_000
const REFUSAL = 'The tool results for this turn are too large.'
// what pi.ts adds after the browser's own answer, or added when a recording was made: never counted, the browser did not send it
const ADDED = ['Playable checkpoint: ', '[Model builds finished]', '[Code review]']

type Json = Record<string, unknown>
const record = (value: unknown): value is Json => value !== null && typeof value === 'object' && !Array.isArray(value)

function blocks(content: unknown): EditorToolContent[] {
  return (Array.isArray(content) ? content : []).flatMap((part): EditorToolContent[] => {
    if (!record(part)) return []
    if (part.type === 'image' && typeof part.data === 'string') return [{ type: 'image', mimeType: 'image/jpeg', data: part.data }]
    return part.type === 'text' && typeof part.text === 'string' ? [{ type: 'text', text: part.text }] : []
  })
}

const images = (content: EditorToolContent[]) => content.filter((part) => part.type === 'image')
const pictures = (content: EditorToolContent[]) => images(content).map((part) => part.data.length)
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const n = (value: number) => value.toLocaleString('en-US')

if (process.argv.length < 3) throw new Error('Usage: node packages/service/scripts/turn-limit-replay.ts <folder>...')
const rows: string[][] = []
for (const folder of process.argv.slice(2)) {
  const turns = parseTurns(await readFile(join(folder, 'turns.jsonl'), 'utf8'))
  const transcript = parseJsonLines(await readFile(join(folder, 'session.jsonl'), 'utf8')).filter(record)
  const starts = turns.map((turn) => Date.parse(turn.startedAt))
  for (const [index, turn] of turns.entries()) {
    const results = turn.steps.filter((step) => step.tool !== 'compaction')
    const stopped = results.some((step) => !step.ok && step.chars === REFUSAL.length)
    const before = sum(results.filter((step) => step.ok || step.chars !== REFUSAL.length).map((step) => step.chars))
    // the code review's reads and the edits apply_review sent count too, but the main model reads none and no writer made them
    const own = results.filter((step) => step.by === undefined)
    const review = sum(results.filter((step) => step.by !== undefined && (step.ok || step.chars !== REFUSAL.length))
      .map((step) => step.counted ?? step.chars))

    const read: EditorToolContent[] = []
    const previews: EditorToolContent[] = []
    let failedText = 0
    let ownSceneRequests = 0
    for (const entry of transcript) {
      const time = Date.parse(String(entry.timestamp))
      if (time < starts[index] || (index + 1 < starts.length && time >= starts[index + 1])) continue
      const message = entry.type === 'message' && record(entry.message) ? entry.message : null
      if (message === null || message.role !== 'toolResult' || !isEditorTool(String(message.toolName))) continue
      const content = blocks(message.content)
      if (content.length === 1 && content[0].type === 'text' && content[0].text === REFUSAL) continue
      if (message.isError === true) failedText += countedChars(content)
      else if (message.toolName === 'scene_request') ownSceneRequests++
      const added = content.findIndex((part, at) => at > 0 && part.type === 'text' && ADDED.some((start) => part.text.startsWith(start)))
      read.push(...added === -1 ? content : content.slice(0, added))
      if (added !== -1) previews.push(...content.slice(added))
    }
    const seen = pictures(read)
    const built = pictures(previews)
    const text = sum(read.flatMap((part) => part.type === 'text' ? [part.text.length] : []))
    const picturesOnly = before - sum(seen) - sum(built) + countedChars(images([...read, ...previews]))
    // a model writer's calls are the steps the main model has no result for
    const failed = own.filter((step) => !step.ok && step.chars !== REFUSAL.length)
    const writerFailures = Math.max(0, sum(failed.map((step) => step.chars)) - failedText)
    const builds = own.filter((step) => step.ok && step.tool === 'scene_request')
    const unread = Math.max(0, builds.length - ownSceneRequests - built.length)
    const now = countedChars(read) + countedChars(images(previews)) + writerFailures + review
    const most = now + unread * TURN_PICTURE_CHARS + sum(builds.map((step) => Math.max(0, step.chars - TURN_PICTURE_PLAIN_CHARS)))
    rows.push([
      `${relative(process.cwd(), folder) || '.'}${turns.length > 1 ? ` #${index + 1}` : ''}`, turn.outcome,
      `${stopped ? 'over ' : ''}${n(before)}`, stopped || before > MAX_TURN_RESULT_CHARS ? 'yes' : 'no',
      `${seen.length} (${n(sum(seen))})`, `${built.length} (${n(sum(built))})`, n(text), n(before - text - sum(seen) - sum(built)),
      n(picturesOnly), n(now), n(most),
      now > MAX_TURN_RESULT_CHARS ? 'yes' : most + (stopped ? MAX_RESULT_CHARS : 0) <= MAX_TURN_RESULT_CHARS ? 'no' : 'unknown'
    ])
  }
}

const head = ['Recording', 'Outcome', 'Counted before', `Passed ${n(MAX_TURN_RESULT_CHARS)} before`, 'Pictures read (characters)',
  'Model previews read (characters)', 'Text read', 'Counted before, never read', 'Pictures only', 'Counted now', 'Counted now, at most',
  `Passes ${n(MAX_TURN_RESULT_CHARS)} now`]
console.log([head, head.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n'))
console.log(`
A picture counts ${n(TURN_PICTURE_CHARS)} characters now, plus what it has over ${n(TURN_PICTURE_PLAIN_CHARS)}. Of what the editor answered a model
writer, only its preview picture or its failure counts.
Exact: "Counted before" is the sum of the step sizes in turns.jsonl, what the service added up. A turn the limit stopped
  logged its last result as the refusal, not at its size: that result (${n(MAX_RESULT_CHARS)} at most) is in no column, so "over".
Exact: "Text read", the pictures and the model previews come from the results in session.jsonl, block by block as the
  main model received them.
Estimated: "Counted before, never read" is the rest of the step sizes, less the model previews: the text the editor
  answered the model writers, pictures dropped before the model, and the JSON around each picture.
Estimated: "Pictures only" is "Counted before" with every picture the model read at its new cost, model previews
  included, and the model writers' text still counted.
Estimated: "Counted now" is "Text read", the pictures and the model previews at their new cost, the failed steps
  the main model has no result for, taken as the writers' failures, and the code review's steps as the service counted
  them. It is a floor: a preview the writers got and the model never read (a rebuilt or dropped one) counted too, and
  no recording says which builds had one.
Estimated: "Counted now, at most" adds one picture for every other build the writers ran, and all a build's result has
  over ${n(TURN_PICTURE_PLAIN_CHARS)}.
"Passes now" says no only if the largest count stays under the limit, with the missing result for a stopped turn. A
  turn that is not stopped goes on reading, which a replay cannot show.`)
