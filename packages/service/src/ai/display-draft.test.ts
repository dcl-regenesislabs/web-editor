import { validateToolArguments } from '@earendil-works/pi-ai'
import { expect, it, vi } from 'vitest'
import { createModelBuilds, type WriterTurn } from './model-builds.ts'

const usage = { cost: 0, input: 7, output: 4, cacheRead: 0, cacheWrite: 0 }
const preview = { mimeType: 'image/jpeg', width: 40, height: 40, image: 'AAAA' }
const spec = { into: 'Pot', brief: 'Enamel with a raised rim', draft: 'rim()', nearSpawn: true }

function display(enabled = true, refuse = false) {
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
      modelBuildMs: 74
    })
  )
  call.mockResolvedValueOnce(JSON.stringify({ content: JSON.stringify(scene) }))
  call.mockResolvedValueOnce(JSON.stringify({ results: [{ ok: true, result: { id: '533' } }] }))
  if (refuse) call.mockRejectedValueOnce(Error('Missing argument'))
  const write = vi.fn(async (_turns: WriterTurn[]) => ({ text: 'rim(2)', usage }))
  const review = vi.fn(async (_turns: WriterTurn[]) => ({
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
  const turn = review.mock.calls[0][0][0]
  expect(turn.text).toContain('Gloss enamel')
  expect(turn).toMatchObject({ role: 'user', images: [{ data: preview.image }] })
  expect(call.mock.calls.at(-1)?.[1]).toMatchObject({
    request: { reviewOf: { sourceHash: 'new' }, code: refuse ? 'flange(2)' : 'flange()' }
  })
  expect(builds.takeReport()?.text).toContain('visual review: Small lip (edited)')
})

it('refuses unsupported inline orders before placing any targets', async () => {
  const { execute, call } = display()
  for (const fields of [
    { nearSpawn: false },
    { draft: ' ' },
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
