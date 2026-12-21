// node packages/service/scripts/bench-pairs.ts <graded benchmark JSON>
import { readFile } from 'node:fs/promises'
import { pairedSummary } from '../src/ai/bench.ts'

const file = process.argv[2]
if (!file) throw Error('Usage: node packages/service/scripts/bench-pairs.ts <file.json>')
const data = JSON.parse(await readFile(file, 'utf8'))
if (!Array.isArray(data?.pairs)) throw Error('Expected a pairs array')
console.log(JSON.stringify(pairedSummary(data.pairs), null, 2))
