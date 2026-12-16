import { readFile } from 'node:fs/promises'

const [before, after] = process.argv.slice(2)
if (!before) throw Error('Usage: node packages/service/scripts/compare-skills.mjs PREVIOUS_BUNDLE [CANDIDATE_BUNDLE]')
const baseline = JSON.parse(await readFile(before, 'utf8'))
const next = JSON.parse(await readFile(after ?? new URL('../skills/sdk-skills.json', import.meta.url), 'utf8'))

function index(bundle) {
  const entries = new Map(bundle.catalog.map(({ name, description }) => [name + ' (catalog)', description]))
  for (const [path, text] of Object.entries(bundle.files)) {
    let section = path
    let code = false
    for (const line of text.split('\n')) {
      if (line.startsWith('```')) code = !code
      if (!code && /^## /.test(line)) section = path + ' ' + line
      entries.set(section, (entries.get(section) ?? '') + line + '\n')
    }
  }
  return entries
}

const old = index(baseline)
const current = index(next)
console.log('# Browser guidance changes\n')
console.log(baseline.revision + ' → ' + next.revision + '\n')
for (const name of [...new Set([...old.keys(), ...current.keys()])].sort()) {
  if (old.get(name) === current.get(name)) continue
  const change = !old.has(name) ? 'Added' : !current.has(name) ? 'Removed' : 'Changed'
  console.log('- ' + change + ' ' + name)
}
