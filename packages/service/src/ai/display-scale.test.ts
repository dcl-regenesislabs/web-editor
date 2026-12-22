import { expect, it, vi } from 'vitest'
import { createModelBuilds, type WriterTurn } from './model-builds.ts'

const usage = { cost: 0, input: 7, output: 4, cacheRead: 0, cacheWrite: 0 }

function display() {
  const scene = {
    scene: { base: '0,0', parcels: ['0,0'] },
    spawnPoints: [{ position: { x: 8, y: 0, z: 4 }, cameraTarget: { x: 8, y: 1, z: 10 } }]
  }
  const call = vi.fn(async (..._args: unknown[]) =>
    JSON.stringify({ id: '533', script: 'models/src/pot.js', model: 'models/pot.glb', clips: [], displayScale: 3.2 }))
  call.mockResolvedValueOnce(JSON.stringify({ content: JSON.stringify(scene) }))
  call.mockResolvedValueOnce(JSON.stringify({ results: [{ ok: true, result: { id: '533' } }] }))
  const builds = createModelBuilds({ write: async (_turns: WriterTurn[]) => ({ text: 'rim()', usage }), call })
  const execute = (fields: Record<string, unknown>) => builds.tool.execute('call', {
    style: 'Gloss enamel', models: [{ into: 'Pot', brief: 'Enamel with a raised rim', nearSpawn: true, ...fields }]
  }, undefined, undefined, {} as never)
  return { builds, execute, call }
}

it('refuses showcase on anything but a standalone static nearSpawn prop, before placing it', async () => {
  const { execute, call } = display()
  for (const fields of [{ showcase: 'yes' }, { showcase: true, nearSpawn: false }, { showcase: true, requiredClips: ['Idle'] }, { showcase: true, also: ['Copy'] }]) {
    await expect(execute(fields)).rejects.toThrow('showcase')
  }
  expect(call).not.toHaveBeenCalled()
})

it('reports the scale of an enlarged display instance', async () => {
  const { builds, execute, call } = display()
  await execute({ showcase: true })
  await builds.settled()
  expect(call.mock.calls[2][1]).toMatchObject({ request: { nearSpawn: true, showcase: true } })
  expect(builds.takeReport()?.text).toContain('display instance 3.2×')
})
