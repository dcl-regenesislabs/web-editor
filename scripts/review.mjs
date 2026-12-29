import { execFileSync } from 'node:child_process'
import { lstatSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { reviewFile } from './review-rules.mjs'
import { git, receiptPath, root, snapshot } from './review-state.mjs'

function addedLines(base, paths) {
  const patch = git('--literal-pathspecs', 'diff', '-M', '--no-ext-diff', '--no-textconv', '--no-color',
    '-U0', '--inter-hunk-context=0', base, 'HEAD', '--', ...paths)
  const added = new Set()
  for (const match of patch.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm)) {
    const start = Number(match[1])
    const count = Number(match[2] ?? 1)
    for (let line = start; line < start + count; line++) added.add(line)
  }
  return added
}

function audit(base) {
  const changes = git('diff', '--name-status', '-M', '-z', '--diff-filter=AMR', base, 'HEAD').split('\0')
  let warnings = 0
  for (let i = 0; changes[i];) {
    const status = changes[i++]
    const paths = status.startsWith('R') ? [changes[i++], changes[i++]] : [changes[i++]]
    const file = paths.at(-1)
    if (!/\.[cm]?[jt]sx?$/.test(file) || paths.some(name => /(^|\/)\.(env|auth\.json)/.test(name))) continue
    const path = join(root, file)
    if (!lstatSync(path).isFile()) continue
    const source = readFileSync(path, 'utf8')
    for (const { rule, line, message } of reviewFile(file, source, addedLines(base, paths))) {
      const safe = file.replace(/[%\r\n:,]/g, char => '%' + char.charCodeAt(0).toString(16).padStart(2, '0'))
      const prefix = process.env.GITHUB_ACTIONS === 'true'
        ? `::warning file=${safe},line=${line},title=${rule}::`
        : `${file}:${line} [${rule}] `
      console.log(prefix + message)
      warnings++
    }
  }
  console.log(`Review found ${warnings} advisory issue(s). See REVIEW.md for manual review steps.`)
}

function review() {
  const { values } = parseArgs({ options: {
    base: { type: 'string', default: 'origin/main' },
    'test-audit': { type: 'string' },
    'code-simplifier': { type: 'string' }
  } })
  const testAudit = values['test-audit']?.trim()
  const simplification = values['code-simplifier']?.trim()
  if (Boolean(testAudit) !== Boolean(simplification)) throw new Error('Supply both review notes or neither.')
  const before = snapshot(values.base)
  rmSync(receiptPath(), { force: true })
  const base = git('merge-base', before.base, before.head).trim()
  console.log(`Reviewing ${base}..${before.head}`)
  const run = script => execFileSync(process.execPath, [join(root, 'scripts', script)], { cwd: root, stdio: 'inherit' })
  run('check-secrets.mjs')
  audit(base)
  run('validate.mjs')
  const after = snapshot(values.base)
  if (before.head !== after.head || before.base !== after.base) throw new Error('Branch changed during review. Run again.')
  if (testAudit && simplification) {
    writeFileSync(receiptPath(), JSON.stringify({ ...after, testAudit, simplification }), { mode: 0o600 })
    console.log('Saved both review notes for this commit in the local Git directory.')
  } else {
    console.log('Automated checks only. No test-audit or code-simplifier notes recorded.')
  }
}

try {
  review()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
