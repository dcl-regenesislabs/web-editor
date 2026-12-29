import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'

export const root = fileURLToPath(new URL('../', import.meta.url))

export function git(...args) {
  return execFileSync('git', args, { encoding: 'utf8', cwd: root, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
}

export function receiptPath() {
  return resolve(root, git('rev-parse', '--git-path', 'pr-review.json').trim())
}

export function snapshot(base = 'origin/main') {
  if (git('status', '--porcelain')) throw new Error('Commit pending changes before reviewing the branch.')
  const revision = ref => git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}').trim()
  return { head: revision('HEAD'), base: revision(base) }
}
