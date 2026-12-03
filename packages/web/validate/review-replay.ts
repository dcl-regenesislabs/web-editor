// Measures the code reviewer on a recorded session, before it runs beside real turns: replays the recording to its
// first clean build with the game stopped that follows 2,000 characters of game source, then asks for the review N
// times, one after another.
//   env -u ANTHROPIC_API_KEY node packages/web/validate/review-replay.ts <recording folder> --auth <signed-in .auth.json>
//     [--runs 5] [--out <folder>] [--dry]
// A recording folder holds session.jsonl and, when the service wrote one, turns.jsonl. --dry writes the request without
// a model call. Every reply is saved, one that cannot be read too.
import { readFileSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import { ASSISTANT_MODEL, object } from '../../contract/src/assistant.ts'
import { getScriptParams } from '../../ui/src/script/parser.ts'
import { parseJsonLines, parseTurns } from '../../service/src/ai/bench-counts.ts'
import { readChecklist, reviewRequest, sceneText } from '../../service/src/ai/code-review.ts'
import { createPiFactory } from '../../service/src/ai/pi.ts'
import { recordedCalls, replayToReview, type PrefabShape, type ReplayKit } from '../../service/src/ai/review-replay.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { auth: { type: 'string' }, runs: { type: 'string', default: '5' }, out: { type: 'string' }, dry: { type: 'boolean', default: false } }
})
const [folder] = positionals
if (folder === undefined || (!values.dry && values.auth === undefined)) {
  throw new Error('Usage: node packages/web/validate/review-replay.ts <recording folder> --auth <.auth.json> [--runs 5] [--out <folder>] [--dry]')
}
const out = values.out ?? join(folder, 'review-replay')
// a recording or a reply can name things with control characters, which a terminal would run
const print = (line: string): void => console.log(line.replace(/[\x00-\x1f\x7f]/g, '?'))
await mkdir(out, { recursive: true })

const PREFABS = new URL('../../desktop/prefabs/', import.meta.url)
const RUNTIME = new URL('../../desktop/runtime-modules/', import.meta.url)
const read = (url: URL): string | undefined => {
  try { return readFileSync(url, 'utf8') } catch { return undefined }
}

// a project's custom/<folder>/ is the kit's prefabs/<slug>/, the slug's hyphens written as underscores
const prefabUrl = (path: string): URL | undefined => {
  const match = /^custom\/([^/]+)\/(.+)$/.exec(path)
  return match === null ? undefined : new URL(`${match[1].replace(/_/g, '-')}/${match[2]}`, PREFABS)
}
const runtimeUrl = (path: string): URL | undefined => {
  const match = /^src\/scripts\/runtime\/(.+)$/.exec(path)
  return match === null ? undefined : new URL(match[1], RUNTIME)
}

function shape(slug: string): PrefabShape | undefined {
  const text = read(new URL(`${slug}/composite.json`, PREFABS))
  if (text === undefined) return undefined
  const composite: unknown = JSON.parse(text)
  const byEntity = new Map<string, Record<string, unknown>>()
  for (const component of object(composite) && Array.isArray(composite.components) ? composite.components : []) {
    if (!object(component) || typeof component.name !== 'string' || !object(component.data)) continue
    for (const [entity, value] of Object.entries(component.data)) {
      byEntity.set(entity, { ...byEntity.get(entity), [component.name]: object(value) ? value.json : undefined })
    }
  }
  const ids = [...byEntity.keys()].sort((a, b) => Number(a) - Number(b))
  return {
    entities: ids.map((id) => {
      const components = byEntity.get(id) ?? {}
      const transform = object(components['core::Transform']) ? components['core::Transform'] : {}
      const name = components['core-schema::Name']
      const script = components['asset-packs::Script']
      const parent = ids.indexOf(String(transform.parent))
      return {
        ...object(name) && typeof name.value === 'string' ? { name: name.value } : {},
        ...parent >= 0 ? { parent } : {},
        ...object(transform.position) ? { position: transform.position } : {},
        ...object(transform.rotation) ? { rotation: transform.rotation } : {},
        ...object(transform.scale) ? { scale: transform.scale } : {},
        components: Object.keys(components).filter((key) => key.startsWith('core::') && key !== 'core::Transform').map((key) => key.slice('core::'.length)),
        scripts: (object(script) && Array.isArray(script.value) ? script.value : []).flatMap((item) =>
          object(item) && typeof item.path === 'string' ? [item.path.replace('{assetPath}', `custom/${slug.replace(/-/g, '_')}`)] : [])
      }
    })
  }
}

const kit: ReplayKit = {
  prefab: shape,
  params: (source) => Object.fromEntries(Object.entries(getScriptParams(source).params).map(([key, param]) => [key, param.value])),
  file: (path) => {
    const url = prefabUrl(path) ?? runtimeUrl(path)
    return url === undefined ? undefined : read(url)
  }
}

const sessionText = await readFile(join(folder, 'session.jsonl'), 'utf8')
const entries = parseJsonLines(sessionText)
const first = entries.find(object)
const started = first === undefined ? 0 : Date.parse(String(first.timestamp))
const turns = await readFile(join(folder, 'turns.jsonl'), 'utf8').then(parseTurns, () => [])
const calls = recordedCalls(entries)

const point = replayToReview(calls, turns.map((turn) => Date.parse(turn.startedAt) - started), kit)
if (point === undefined) throw new Error('The recording has no clean build with the game stopped after 2,000 characters of game source.')
const checklist = await readChecklist()
const input = { ...point.input, scene: sceneText(point.scene, point.input.files) }
const request = reviewRequest(checklist, input)
await writeFile(join(out, 'request.txt'), request)
for (const file of point.input.files) {
  await mkdir(dirname(join(out, 'files', file.path)), { recursive: true })
  await writeFile(join(out, 'files', file.path), file.text)
}
await writeFile(join(out, 'point.json'), JSON.stringify({
  calledSeconds: point.calledMs / 1000, answeredSeconds: point.answeredMs === undefined ? null : point.answeredMs / 1000, written: point.written,
  files: point.input.files.map((file) => ({ path: file.path, lines: file.text.split('\n').length, chars: file.text.length })),
  guides: point.input.guides.map((guide) => guide.path), notes: point.input.notes.length, missing: point.input.missing, problems: point.problems,
  requestChars: request.length, checklist: checklist.version
}, null, 2))
print(`review point: the build called at ${(point.calledMs / 1000).toFixed(1)} s, after ${point.written} characters of game source`)
print(`files: ${point.input.files.map((file) => `${file.path} (${file.text.split('\n').length} lines)`).join(', ')}`)
print(`guides: ${point.input.guides.map((guide) => guide.path).join(', ') || 'none'}; notes: ${point.input.notes.length}; request: ${request.length} characters`)
for (const line of [...point.input.missing, ...point.problems]) print(`  note: ${line}`)
if (values.dry) process.exit(0)

const factory = await createPiFactory(values.auth ?? '', ASSISTANT_MODEL)
const providers = await factory.providers()
if (!providers.some((provider) => provider.id === 'claude' && provider.available)) throw new Error('The auth file holds no signed-in Claude session.')
const agent = await factory.create({ provider: 'claude', model: ASSISTANT_MODEL, text: '' }, async () => { throw new Error('The reviewer has no tools.') }, () => {})
if (agent.review === undefined) throw new Error('This agent cannot review.')
try {
  const runs = Math.max(1, Number(values.runs))
  for (let index = 1; index <= runs; index++) {
    const run = await agent.review(input, AbortSignal.timeout(900_000))
    await writeFile(join(out, `run-${index}.reply.txt`), run.text)
    const edits = run.findings.flatMap((finding) => finding.kind === 'finding' ? finding.edits : [])
    const summary = {
      run: index, outcome: run.outcome, reason: run.reason, seconds: Math.round(run.ms / 100) / 10, usage: run.usage, checked: run.checked,
      edits: { valid: edits.filter((edit) => edit.problem === undefined).length, total: edits.length },
      findings: run.findings.map(({ text: _text, ...finding }) => finding)
    }
    await writeFile(join(out, `run-${index}.json`), JSON.stringify(summary, null, 2))
    print(`run ${index}: ${run.outcome} in ${summary.seconds} s, ${run.usage?.input ?? 0} in / ${run.usage?.output ?? 0} out tokens, ` +
      `edits ${summary.edits.valid}/${summary.edits.total} valid`)
    for (const finding of run.findings) {
      print(`  ${finding.id ?? finding.state} ${finding.rule} ${finding.severity ?? ''} ${finding.where}${finding.problem === undefined ? '' : ` — invalid: ${finding.problem}`}`)
    }
  }
} finally {
  agent.dispose()
}
