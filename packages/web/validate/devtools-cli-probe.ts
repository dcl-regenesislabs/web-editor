import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { connectDevtoolsCli } from './devtools-cli.ts'

const [cli, pageId] = process.argv.slice(2)
if (!cli || !pageId) throw new Error('Pass the DevTools CLI path and an owned blank page ID.')
const browser = connectDevtoolsCli({ cli, pageId, timeoutMs: 90_000 })
const id = randomUUID()
try {
  const result = await browser.evaluate(async id => {
    const page = window as unknown as { __driverProbeCalls?: Record<string, number> }
    const calls = page.__driverProbeCalls ??= {}
    calls[id] = (calls[id] ?? 0) + 1
    const startedAt = new Date().toISOString()
    const start = performance.now()
    await new Promise(resolve => setTimeout(resolve, 61_000))
    return { id, executions: calls[id], elapsedMs: performance.now() - start, startedAt, finishedAt: new Date().toISOString() }
  }, id)
  assert.equal(result.executions, 1)
  assert.ok(result.elapsedMs >= 60_000)
  await browser.evaluate(id => {
    const page = window as unknown as { __driverProbeCalls?: Record<string, number> }
    if (page.__driverProbeCalls) delete page.__driverProbeCalls[id]
  }, id)
  console.log(JSON.stringify(result, null, 2))
} finally {
  browser.close()
}
