// Counts what recorded benchmark turns did (docs/ASSISTANT-BENCHMARK.md):
//   node packages/service/scripts/bench-counts.ts [--scored served,lit] <folder>...
// A folder holds one run (session.jsonl, and turns.jsonl or the turns.json that /admin/ answers) or folders that do.
import { readdir, readFile } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import { parseArgs } from 'node:util'
import { countRecording, countsTable, parseJsonLines, parseTurns, type CountedRun } from '../src/ai/bench-counts.ts'

const { values, positionals } = parseArgs({ options: { scored: { type: 'string' } }, allowPositionals: true })
if (positionals.length === 0) throw new Error('Usage: node packages/service/scripts/bench-counts.ts [--scored name,name] <folder>...')
const scored = values.scored?.split(',').map((name) => name.trim()).filter((name) => name !== '')

async function recordings(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true })
  const turns = entries.find((entry) => entry.isFile() && (entry.name === 'turns.jsonl' || entry.name === 'turns.json'))
  if (turns !== undefined) return [join(folder, turns.name)]
  const below = await Promise.all(entries.filter((entry) => entry.isDirectory()).map((entry) => recordings(join(folder, entry.name))))
  return below.flat().sort()
}

const runs: CountedRun[] = []
for (const root of positionals) {
  for (const file of await recordings(root)) {
    const folder = dirname(file)
    const turns = parseTurns(await readFile(file, 'utf8'))
    const transcript = parseJsonLines(await readFile(join(folder, 'session.jsonl'), 'utf8').catch(() => ''))
    runs.push({ name: relative(root, folder).split('\\').join('/') || '.', turns: countRecording(turns, transcript, { scored }) })
  }
}
if (runs.length === 0) throw new Error('No recording found: expected a folder holding turns.jsonl (or turns.json) and session.jsonl')
console.log(countsTable(runs))
