import { validateToolArguments } from '@earendil-works/pi-ai'
import { expect, it, vi } from 'vitest'
import { createModelBuilds, type ModelWriter } from './model-builds.ts'
import { designOf } from './game-plan.ts'
import { assignMoments } from './gameplay.ts'
import { placementTargets } from './prefab-plan.ts'

const press = { name: 'West press', slug: 'builtin:work-station', params: { itemHeight: 1.05 } }
const east = { into: 'East art', at: [6, 0, 2], rootName: 'East press' }
const row = { into: 'West art', brief: 'Cast iron press', at: [2, 0, 2], placePrefab: press, also: [east] }

it('places two working stations and a decorative copy with one model writer', async () => {
  const call = vi.fn(async (_tool: string, args: Record<string, unknown>) => {
    if (args.label === 'Placing model behaviors') return JSON.stringify({ results: [
      { ok: true, result: { rootId: '701', visualId: '702' } },
      { ok: true, result: { rootId: '703', visualId: '704' } }
    ] })
    if (args.label === 'Placing model targets') return JSON.stringify({ results: [{ ok: true, result: { id: '705' } }] })
    return JSON.stringify({ id: '702', also: [{ into: '704', id: '704' }, { into: '705', id: '705' }] })
  })
  const write = vi.fn<ModelWriter>(async () => ({
    text: 'root.clear()', usage: { cost: 0, input: 50, output: 10, cacheRead: 0, cacheWrite: 0 }
  }))
  const builds = createModelBuilds({ write, call, composition: true })
  const models = [{ ...row, also: [east, { into: 'Display', at: [9, 0, 2] }] }]
  const args = validateToolArguments(builds.tool, { type: 'toolCall', id: 'id', name: 'build_models', arguments: { models, style: '' } })
  const result = await builds.tool.execute('call', args, undefined, undefined, {} as never)
  await builds.settled()
  expect(write).toHaveBeenCalledTimes(1)
  expect(JSON.stringify(result.content)).toContain('East press')
  expect(call.mock.calls.map(([, args]) => args.request)).toMatchObject([
    { requests: [
      { type: 'placePrefab', ...press, position: { x: 2 } },
      { type: 'placePrefab', ...press, name: 'East press', position: { x: 6 } }
    ] },
    { requests: [{ type: 'createEntity', name: 'Display' }] },
    { type: 'buildModel', into: '702', also: [{ into: '704' }, { into: '705' }] }
  ])
})

it('shares repeated behavior names with script writers', () => {
  const text = 'A print shop'
  const design = designOf({
    game: text, look: text, place: text, screen: text, loop: text, content: text,
    session: text, feedback: text, firstTenSeconds: text, models: [row]
  })
  expect(design?.text).toContain('"rootName":"East press"')
  for (const target of ['East press', 'East art']) {
    const moments = [{ target, kind: 'work', outcome: 'Stamp the page' }]
    expect(assignMoments({ models: [row], moments })[0].target).toBe(row.into)
  }
})

it('rejects an unbound behavior name before placing anything', () => {
  expect(() => placementTargets([{ ...row, placePrefab: undefined }])).toThrow('placePrefab')
  expect(() => placementTargets([{ ...row, also: [{ ...east, at: undefined }] }])).toThrow('needs at')
  expect(() => placementTargets([{ ...row, placePrefab: { ...press, offset: [0, 1, 0] } }])).toThrow('floor-based')
})
