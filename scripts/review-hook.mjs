import { readFileSync } from 'node:fs'
import { git, receiptPath, snapshot } from './review-state.mjs'

const event = JSON.parse(readFileSync(0, 'utf8'))
const input = event.tool_input ?? {}
const create = /(?:^|[;&|(\n])\s*(?:[^\s;&|]*[\\/])?gh(?:\.exe)?\s+(?:(?:-R|--repo)(?:=|\s+)\S+\s+)?pr\s+create(?=\s|$|[;&|)])/i

function target() {
  if (event.tool_name?.endsWith('__create_pull_request')) return input
  const command = input.command ?? ''
  const match = create.exec(command)
  if (!match) return
  const args = command.slice(match.index + match[0].length)
  if (/^\s+(?:-h|--help)(?:\s|$)/.test(args)) return
  return {
    head: /\s(?:-H|--head)(?:=|\s+)['"]?([^\s'";&|]+)/.exec(args)?.[1],
    base: /\s(?:-B|--base)(?:=|\s+)['"]?([^\s'";&|]+)/.exec(args)?.[1]
  }
}

function reviewed({ head, base = 'main' }) {
  try {
    const receipt = JSON.parse(readFileSync(receiptPath(), 'utf8'))
    const current = snapshot('origin/' + base)
    if (head && head !== git('branch', '--show-current').trim()) return false
    return receipt.head === current.head && receipt.base === current.base && receipt.testAudit && receipt.simplification
  } catch {
    return false
  }
}

const pr = target()
if (pr && !reviewed(pr)) {
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision: 'deny',
      permissionDecisionReason: 'Review the PR branch first. Follow REVIEW.md and both repository skills, resolve blockers, then run npm run review -- --test-audit "<evidence>" --code-simplifier "<evidence>" on the clean branch. Retry after it passes.'
    }
  }))
}
