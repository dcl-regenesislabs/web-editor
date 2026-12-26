import fs from 'node:fs/promises'
import path from 'node:path'

import { cleanBuild, loadedClean } from '../../service/src/ai/game-review.ts'

function actions(tool) {
  if (tool.name !== 'playtest' || tool.error || !tool.result) return []
  if (tool.args.action !== 'steps') return [{ args: tool.args, result: tool.result }]
  return (tool.result.steps ?? []).map((step, index) => ({
    args: tool.args.steps?.[(step.step ?? index + 1) - 1] ?? {}, result: step
  }))
}

export function summarize(turn, folder) {
  if (turn.kind !== 'game' || !Array.isArray(turn.tools)) throw new Error(`${folder} is not a recorded game trial`)
  const calls = turn.tools
  const first = (predicate, returned = false) => {
    const call = calls.find(predicate)
    return call ? (call.startedMs + (returned ? call.durationMs ?? 0 : 0)) / 1000 : null
  }
  const completed = calls.flatMap(actions).filter(({ result }) => result.ok !== false)
  const lastBuild = calls.findLast(call => call.name === 'build')
  const keys = [...new Set(completed.flatMap(({ args }) => args.action === 'input' ? args.keys ?? [] : []))]
  const asserted = ({ args, result }) => args.action === 'waitFor' && typeof args.path === 'string' && result.ok === true
  return {
    run: path.basename(path.resolve(folder)), prompt: turn.prompt, model: turn.model, effort: turn.effort,
    assistantFailure: turn.failure ?? null,
    lastBuildLoadedClean: lastBuild ? !lastBuild.error && loadedClean(JSON.stringify(lastBuild.result)) : null,
    seconds: {
      total: turn.totalMs / 1000, firstModel: turn.firstModelMs === undefined ? null : turn.firstModelMs / 1000,
      firstCleanBuild: first((call) => call.name === 'build' && !call.error && cleanBuild(JSON.stringify(call.result)), true),
      firstPlaytest: first((call) => call.name === 'playtest' && call.args.action !== 'stop'),
      firstCompletedInput: first((call) => actions(call).some(({ args, result }) =>
        (args.action === 'input' || args.action === 'click') && result.ok !== false), true),
      firstReturnedStateAssertion: first((call) => actions(call).some(asserted), true)
    },
    counts: {
      builds: calls.filter((call) => call.name === 'build').length,
      mobileLayoutChecks: calls.filter((call) => call.name === 'mobile_check').length,
      prefabImports: calls.filter((call) => call.name === 'asset_request' && call.args.action === 'import_prefab').length,
      scriptWrites: calls.filter((call) => ['write_file', 'edit_file'].includes(call.name) && call.args.path?.startsWith('src/scripts/')).length,
      browserCalls: calls.length, modelPlacements: turn.placements?.length ?? 0,
      generatedPlacements: turn.placements?.filter(item => item.source === 'generated').length ?? 0,
      catalogPlacements: turn.placements?.filter(item => item.source === 'catalog').length ?? 0,
      toolErrors: calls.filter((call) => call.error).length,
      failedStepRuns: calls.filter((call) => call.name === 'playtest' && call.args.action === 'steps' && call.result?.ok === false).length,
      passedStateAssertions: completed.filter(asserted).length,
      passedMobileLayoutChecks: calls.filter((call) => call.name === 'mobile_check' && call.result?.passed === true).length,
      mobileRuntimeImages: calls.filter((call) => call.name === 'view' && call.result?.framed === 'mobile preview' && call.result.image).length
    },
    completedInputKeys: keys.sort(),
    assertedPaths: [...new Set(completed.filter(asserted).map(({ args }) => args.path.replace(/0x[0-9a-f]{40}/gi, '<player>')))]
  }
}

if (import.meta.main) {
  const folders = process.argv.slice(2)
  if (folders.length === 0) throw new Error('Usage: node packages/web/validate/game-report.mjs RUN_DIR [RUN_DIR ...]')
  const runs = await Promise.all(folders.map(async (folder) => summarize(JSON.parse(await fs.readFile(path.join(folder, 'turn.json'), 'utf8')), folder)))
  console.log(JSON.stringify({
    scope: 'Browser-tool trials, not chat UI or physical-device tests. Compare repeated runs with the same prompt, model, effort and runtime.',
    interpretation: 'Completed input means the tool returned, not that movement occurred. Assertions and captures need semantic and visual review; an image can show an error. These counts do not certify a working loop, polish or fun.',
    runs
  }, null, 2))
}
