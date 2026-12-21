// node packages/service/scripts/measurements.ts <recording directory or service log>...
import { readFile, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { parseJsonLines, parseTurns } from '../src/ai/bench-counts.ts'
import { parseArgs } from 'node:util'
import { measurementReport, measurementTable, recordedRows } from '../src/ai/measurement-report.ts'
import type { MeasurementRow } from '../src/ai/measurements.ts'

const rows: MeasurementRow[] = []
const seen = new Set<string>()
let duplicates = 0
let recordings = 0
let unmatchedEntries = 0

async function recording(folder: string, file: string, transcript?: string) {
  const turns = parseTurns(await readFile(join(folder, file), 'utf8'))
  if (!turns.length) throw Error('Empty or unreadable turn record in ' + folder)
  const data = transcript && turns.some(t => !t.timing?.measurements) ? await readFile(join(folder, transcript), 'utf8') : ''
  const entries = parseJsonLines(data)
  unmatchedEntries += data.split('\n').filter(line => line.trim()).length - entries.length
  let fresh = false
  recordedRows(turns, entries).forEach((row, i) => {
    const { conversation, turnId, startedAt } = turns[i]
    const key = JSON.stringify([conversation, turnId, startedAt])
    if (seen.has(key)) {
      duplicates++
      return
    }
    seen.add(key)
    rows.push(row)
    fresh = true
  })
  if (fresh) recordings++
}

async function visit(folder: string) {
  const entries = await readdir(folder, { withFileTypes: true })
  const files = new Set(entries.map(e => e.name))
  const turns = ['turns.jsonl', 'turns.json'].find(name => files.has(name))
  if (turns) return recording(folder, turns, files.has('session.jsonl') ? 'session.jsonl' : undefined)
  const downloads = entries.filter(e => e.name.endsWith('.turns'))
  for (const { name } of downloads) {
    const transcript = name.slice(0, -6) + '.jsonl'
    await recording(folder, name, files.has(transcript) ? transcript : undefined)
  }
  if (!downloads.length) for (const entry of entries) if (entry.isDirectory()) await visit(join(folder, entry.name))
}

let logFiles = 0
const { values, positionals } = parseArgs({ options: { table: { type: 'boolean' } }, allowPositionals: true })
for (const path of positionals) {
  if ((await stat(path)).isDirectory()) await visit(path)
  else {
    logFiles++
    const marker = 'assistant measurements '
    for (const line of (await readFile(path, 'utf8')).split('\n')) {
      const start = line.indexOf(marker)
      if (start < 0) continue
      const row = JSON.parse(line.slice(start + marker.length))
      if (row.source !== 'live' || !row.counts) throw Error('Invalid measurement row')
      rows.push(row)
    }
  }
}
if (logFiles && recordings) throw Error('Compare either recordings or logs in one report to avoid counting the same turn twice')
if (!rows.length) throw Error('No measurements found. Supply recording directories or plain service logs.')
const report = measurementReport(rows)
if (values.table) {
  console.log(measurementTable(report))
  console.error('Recordings', recordings, 'Log files', logFiles, 'Duplicate turns skipped', duplicates, 'Unreadable entries', unmatchedEntries)
} else console.log(JSON.stringify({ recordings, logFiles, duplicates, unmatchedEntries, ...report }, null, 2))
