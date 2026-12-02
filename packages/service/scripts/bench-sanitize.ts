// Writes a copy of one recorded run that holds no wallet, text, path or picture (docs/ASSISTANT-BENCHMARK.md):
//   node packages/service/scripts/bench-sanitize.ts [--scored name,name] <recording folder> <new folder>
// The counts of the copy are those of the recording; what bench-counts.ts does not read is gone.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { parseJsonLines, parseTurns } from '../src/ai/bench-counts.ts'
import { sanitizeTranscript, sanitizeTurns } from '../src/ai/bench-sanitize.ts'

const { values, positionals: [from, to] } = parseArgs({ options: { scored: { type: 'string' } }, allowPositionals: true })
if (from === undefined || to === undefined) throw new Error('Usage: node packages/service/scripts/bench-sanitize.ts [--scored name,name] <recording folder> <new folder>')
const scored = values.scored?.split(',').map((name) => name.trim()).filter((name) => name !== '')
const lines = (entries: unknown[]): string => entries.map((entry) => `${JSON.stringify(entry)}\n`).join('')
const turns = sanitizeTurns(parseTurns(await readFile(join(from, 'turns.jsonl'), 'utf8').catch(() => readFile(join(from, 'turns.json'), 'utf8'))))
const transcript = sanitizeTranscript(parseJsonLines(await readFile(join(from, 'session.jsonl'), 'utf8')), { scored })
await mkdir(to, { recursive: true })
await writeFile(join(to, 'turns.jsonl'), lines(turns))
await writeFile(join(to, 'session.jsonl'), lines(transcript))
