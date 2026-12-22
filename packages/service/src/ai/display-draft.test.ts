import { validateToolArguments } from '@earendil-works/pi-ai'
import { expect, it, vi } from 'vitest'
import { createModelBuilds, MODEL_WRITER_PROMPT, type ModelWriter, type WriterTurn } from './model-builds.ts'
import { WEB_ASSISTANT_PROMPT } from './prompt.ts'
import { createSkillsComponent } from '../adapters/skills.ts'

const usage = { cost: 0, input: 7, output: 4, cacheRead: 0, cacheWrite: 0 }
const preview = { mimeType: 'image/jpeg', width: 40, height: 40, image: 'AAAA' }
const spec = { into: 'Pot', brief: 'Enamel with a raised rim', draft: 'rim()', nearSpawn: true }

function display(enabled = true, refuse = false, overrides = {}) {
  const scene = {
    scene: { base: '0,0', parcels: ['0,0'] },
    spawnPoints: [{ position: { x: 8, y: 0, z: 4 }, cameraTarget: { x: 8, y: 1, z: 10 } }]
  }
  const call = vi.fn(async (..._args: unknown[]) =>
    JSON.stringify({
      id: '533',
      script: 'models/src/pot.js',
      model: 'models/pot.glb',
      sourceHash: 'new',
      clips: [],
      preview,
      modelBuildMs: 74, ...overrides
    })
  )
  call.mockResolvedValueOnce(JSON.stringify({ content: JSON.stringify(scene) }))
  call.mockResolvedValueOnce(JSON.stringify({ results: [{ ok: true, result: { id: '533' } }] }))
  if (refuse) call.mockRejectedValueOnce(Error('Missing argument'))
  const write = vi.fn<ModelWriter>(async () => ({ text: 'rim(2)', usage }))
  const review = vi.fn(async (_turns: WriterTurn[], _signal: AbortSignal, _effort?: string) => ({
    text: JSON.stringify({ finding: 'Small lip', edits: [['rim', 'flange']] }),
    usage
  }))
  const builds = createModelBuilds({ composition: true, displayDraft: enabled, write, review, call })
  const execute = (models: Record<string, unknown>[]) =>
    builds.tool.execute('call', { style: 'Gloss enamel', models }, undefined, undefined, {} as never)
  return { builds, execute, call, write, review }
}

it.each([false, true])('keeps inline props on the reviewed export path, refusal %s', async (refuse) => {
  const { builds, execute, call, write, review } = display(true, refuse)
  const args = validateToolArguments(builds.tool, {
    type: 'toolCall',
    id: 'call',
    name: 'build_models',
    arguments: { style: 'Gloss enamel', models: [spec] }
  })
  expect(args).toMatchObject({ models: [spec] })
  await execute([spec])
  await builds.settled()
  expect(call.mock.calls[2][1]).toMatchObject({ request: { type: 'buildModel', into: '533', code: 'rim()' } })
  expect(write).toHaveBeenCalledTimes(refuse ? 1 : 0)
  if (refuse) expect(write.mock.calls[0][0].at(-1)?.text).toContain('Missing argument')
  expect(review.mock.calls[0][2]).toBe(refuse ? 'medium' : 'low')
  const turn = review.mock.calls[0][0][0]
  expect(turn.text).toContain('Gloss enamel')
  expect(turn).toMatchObject({ role: 'user', images: [{ data: preview.image }] })
  expect(call.mock.calls.at(-1)?.[1]).toMatchObject({
    request: { reviewOf: { sourceHash: 'new' }, code: refuse ? 'flange(2)' : 'flange()' }
  })
  expect(builds.takeReport()?.text).toContain('visual review: Small lip (edited)')
})

it('defaults the coordinator and model writer to Decentraland texture sizes even in high detail', async () => {
  // the coordinator reads the script rules on demand, before writing model code itself
  expect(WEB_ASSISTANT_PROMPT).toContain('read model-building/script.md')
  for (const prompt of [(await createSkillsComponent()).read('model-building/script.md'), MODEL_WRITER_PROMPT]) {
    expect(prompt).toContain('power-of-two textures up to 1024 px per side, even for AAA models')
    expect(prompt).toContain('Reserve larger high-detail canvases (up to 4096 px) for deliberate downsampling')
  }
})

it('keeps a high-detail model in the specialist writer, including repair and visual edits', async () => {
  const { builds, execute, call, write, review } = display(true, true)
  await execute([{ into: 'Pot', brief: spec.brief, nearSpawn: true, detail: 'high' }])
  await builds.settled()
  expect(write).toHaveBeenCalledTimes(2)
  for (const [turns, , effort] of [...write.mock.calls, ...review.mock.calls]) {
    expect(turns[0].text).toContain('400000 triangles')
    expect(turns[0].text).toContain('Author textures at 1024 px per side or smaller')
    expect(turns[0].text).toContain('1024 px per side in the exported GLB')
    expect(turns[0].text).toContain(spec.brief)
    expect(effort).toBe('medium')
  }
  expect(call.mock.calls.slice(2).map(([, args]) => args)).toMatchObject([
    { request: { type: 'buildModel', detail: 'high', code: 'rim(2)' } },
    { request: { type: 'buildModel', detail: 'high', code: 'rim(2)' } },
    { request: { type: 'buildModel', detail: 'high', code: 'flange(2)', reviewOf: { sourceHash: 'new' } } }
  ])
})

it('refuses unsupported inline orders before placing any targets', async () => {
  const { execute, call } = display()
  for (const fields of [
    { nearSpawn: false },
    { showcase: 'yes' },
    { draft: ' ' },
    { detail: 'high' },
    { draft: 'a'.repeat(6001) },
    { requiredClips: ['Idle'] },
    { referenceImage: 1 },
    { script: 'models/src/pot.js' },
    { also: ['Copy'] }
  ]) {
    await expect(execute([{ ...spec, ...fields }])).rejects.toThrow()
  }
  await expect(execute([spec, { ...spec, into: 'Other' }])).rejects.toThrow()
  expect(call).not.toHaveBeenCalled()
  const off = display(false)
  await expect(off.execute([spec])).rejects.toThrow()
  expect(off.call).not.toHaveBeenCalled()
})

it.each([{ warnings: ['floating pieces'] }, { clips: ['Spin'] }])('retains full review for a draft with %j', async overrides => {
  const { builds, execute, review } = display(true, false, overrides)
  await execute([spec])
  await builds.settled()
  expect(review.mock.calls[0][2]).toBe('medium')
})

it('reports the actual instance scale after a visual correction', async () => {
  const { builds, execute, call } = display(true, false, { displayScale: 3.2 })
  await execute([{ ...spec, showcase: true }])
  await builds.settled()
  expect(call.mock.calls[2][1]).toMatchObject({ request: { nearSpawn: true, showcase: true } })
  expect(builds.takeReport()?.text).toContain('display instance 3.2×')
})

it('keeps budget advice visible without escalating a simple visual review', async () => {
  const { builds, execute, review } = display(true, false, { budgetOnly: true, warnings: ['High texture count'] })
  await execute([spec])
  await builds.settled()
  expect(review.mock.calls[0][0][0].text).toContain('High texture count')
  expect(review.mock.calls[0][2]).toBe('low')
  expect(builds.takeReport()?.text).toContain('High texture count')
})
