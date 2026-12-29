import { expect, it } from 'vitest'
import { reviewFile } from './review-rules.mjs'

it('flags only new empty tests and self-comparisons, leaving independent expectations alone', () => {
  const source = [
    'it("existing", () => {})',
    'it("empty", async () => {})',
    'expect(score).toEqual(',
    '  score)',
    'expect(score).toBe(expectedScore)',
    'expect(next()).toBe(next())',
    '// expect(value).toBe(value)'
  ].join('\r\n')
  const findings = reviewFile('scores.test.ts', source, new Set([2, 4, 5, 6, 7]))
  expect(findings).toMatchObject([{ rule: 'test-audit', line: 2 }, { rule: 'test-audit', line: 4 }])
})

it('points at repeated branches and rethrows without flagging different results or error handling', () => {
  const source = [
    'const title = enabled ? <On/> : <On/>',
    'if (active) {',
    '  start()',
    '} else {',
    '  start()',
    '}',
    'try { start() } catch (cause) { throw cause }',
    'const icon = enabled ? <On/> : <Off/>',
    'try { start() } catch (cause) { throw new Error("start failed", { cause }) }'
  ].join('\n')
  const findings = reviewFile('panel.tsx', source, new Set([1, 5, 7, 8, 9]))
  expect(findings.map(({ rule, line }) => [rule, line])).toEqual([
    ['code-simplifier', 1], ['code-simplifier', 5], ['code-simplifier', 7]
  ])
})
