import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'

it('requires both reviews and passing checks on the current branch before an agent opens a PR', () => {
  mkdirSync('.data', { recursive: true })
  const cwd = mkdtempSync(join('.data', 'review-test-'))
  const git = (...args) => execFileSync('git', ['-c', 'core.hooksPath=unused', '-c', 'user.name=Test',
    '-c', 'user.email=test@example.org', '-c', 'commit.gpgsign=false', ...args], { cwd })
  const run = (args, input) => spawnSync(process.execPath, args, {
    cwd, input, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: 'true' }
  })
  const hook = (command, tool_name = 'Bash') => {
    const result = run(['scripts/review-hook.mjs'], JSON.stringify({ tool_name, tool_input: { command } }))
    expect(result.status, result.stderr).toBe(0)
    return result.stdout && JSON.parse(result.stdout).hookSpecificOutput.permissionDecision
  }
  try {
    mkdirSync(join(cwd, 'scripts'))
    for (const name of ['review-hook', 'review-state', 'review', 'review-rules', 'check-secrets']) {
      const file = `scripts/${name}.mjs`
      copyFileSync(file, join(cwd, file))
    }
    writeFileSync(join(cwd, 'scripts/validate.mjs'), "import { existsSync } from 'node:fs'\nprocess.exitCode = Number(existsSync('fail'))")
    writeFileSync(join(cwd, '.gitignore'), 'fail\n')
    writeFileSync(join(cwd, 'legacy.test.ts'), 'test("legacy", () => {})\n')
    git('init', '--quiet')
    git('add', '.')
    git('commit', '-qm', 'Initial')
    git('update-ref', 'refs/remotes/origin/main', 'HEAD')
    git('mv', 'legacy.test.ts', 'renamed.test.ts')
    writeFileSync(join(cwd, 'score.test.ts'), 'it("score", () => {})\n')
    git('add', '.')
    git('commit', '-qm', 'Add a test')
    expect(hook('gh pr view')).toBe('')
    expect(hook('gh pr create --help')).toBe('')
    expect(hook('npm run review -- --test-audit "checked gh pr create with flags"')).toBe('')
    expect(hook('/usr/bin/gh pr create')).toBe('deny')
    expect(hook('git status && gh pr create --fill')).toBe('deny')
    const review = ['scripts/review.mjs']
    const checks = run(review)
    expect(checks.status, checks.stderr).toBe(0)
    expect(checks.stdout).toContain('::warning file=score.test.ts,line=1,title=test-audit::')
    expect(checks.stdout).not.toContain('renamed.test.ts')
    expect(hook('gh pr create')).toBe('deny')
    const notes = ['--test-audit', 'Checked score behavior', '--code-simplifier', 'Reviewed score paths']
    const reviewed = run([...review, ...notes])
    expect(reviewed.status, reviewed.stderr).toBe(0)
    expect(hook('gh pr create --base main')).toBe('')
    expect(hook('gh pr create --head other')).toBe('deny')
    expect(hook('', 'mcp__github__create_pull_request')).toBe('')
    writeFileSync(join(cwd, 'score.test.ts'), 'it.todo("score")\n')
    expect(hook('gh pr create')).toBe('deny')
    git('commit', '-qam', 'Mark as pending')
    expect(hook('gh pr create')).toBe('deny')
    expect(run([...review, ...notes]).status).toBe(0)
    writeFileSync(join(cwd, 'fail'), '')
    expect(run([...review, ...notes]).status).toBe(1)
    expect(hook('', 'mcp__github__create_pull_request')).toBe('deny')
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}, 60000)
