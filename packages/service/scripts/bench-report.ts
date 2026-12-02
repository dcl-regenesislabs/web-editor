// Compares assistant benchmark runs downloaded from /admin/ (docs/ASSISTANT-BENCHMARK.md):
//   node packages/service/scripts/bench-report.ts <folder>
// A run is <folder>/<release>/<run>/ with its turns.jsonl (or turns.json) beside session.jsonl, or the older
// <folder>/<release>/<run>.json; either turns file may hold what /admin/api/sessions/<wallet>/<conversation> answered.
import { readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { benchTable, summarizeReleases, summarizeRun, type RunSummary } from '../src/ai/bench.ts'
import { parseTurns } from '../src/ai/bench-counts.ts'

const folder = process.argv[2]
if (folder === undefined) throw new Error('Usage: node packages/service/scripts/bench-report.ts <folder>')
const runs: RunSummary[] = []
for (const release of (await readdir(folder, { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()) {
  for (const entry of (await readdir(join(folder, release), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const inside = entry.isDirectory() ? (await readdir(join(folder, release, entry.name))).find((name) => name === 'turns.jsonl' || name === 'turns.json') : undefined
    const file = inside !== undefined ? join(entry.name, inside) : entry.isFile() && entry.name.endsWith('.json') ? entry.name : undefined
    if (file === undefined) continue
    runs.push(summarizeRun({ release, name: entry.name.replace(/\.json$/, ''), turns: parseTurns(await readFile(join(folder, release, file), 'utf8')) }))
  }
}
if (runs.length === 0) throw new Error(`No runs under ${folder}: expected <release>/<run>/turns.jsonl or <release>/<run>.json`)
console.log(benchTable(summarizeReleases(runs)))
