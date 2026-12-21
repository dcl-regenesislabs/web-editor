import { expect, it } from 'vitest'
import type { EditorToolContent } from '../../../contract/src/editor-tools.ts'
import { experiment, observations } from './measurements.ts'
import { prepareInspection } from './model-inspection.ts'
import { modelTargets } from './model-targets.ts'
import { turnTiming } from './turn-timing.ts'

function scenario() {
  let now = 0
  const timing = turnTiming(() => ({ calls: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }), () => now)
  timing.begin()
  const targets = modelTargets()
  targets.reserve(['Lamp', 'Desk'])
  const builds = { targets, settled: async () => { throw Error('unexpected wait for unrelated work') } }
  const measures = observations()
  return { advance: (ms: number) => { now += ms }, timing, targets, measures,
    view: (signal?: AbortSignal) => prepareInspection('view', { entity: 'Lamp' }, builds, timing, measures, signal),
    build: () => prepareInspection('build', {}, builds, timing, measures) }
}

it('measures the first preliminary image separately from final build wait', async () => {
  const s = scenario()
  const capture = s.view()
  s.advance(300)
  s.targets.exported('Lamp')
  const inspect = await capture
  s.advance(50)
  const content: EditorToolContent[] = [{ type: 'image', mimeType: 'image/jpeg', data: 'AAAA' }]
  expect(inspect(content)).toBe(true)
  expect(content[1]).toMatchObject({ text: expect.stringContaining('Preliminary') })
  expect(content[2]).toMatchObject({ text: expect.stringContaining('stand-ins: Desk.') })
  const build = s.build()
  s.advance(40)
  s.targets.release(['Lamp'])
  s.advance(160)
  s.targets.release(['Desk'])
  await build
  expect(s.timing.take()).toMatchObject({ firstEntityPictureMs: 350, waits: { 'target:art': 300, 'build:art': 200 } })
  expect(s.measures.finish()).toMatchObject({ 'view.preliminaryPicture': 1, 'view.entityPicture': 1, 'build.afterEarlyView': 1 })
})

it('keeps an image provisional when review ends during capture and excludes missing pictures', async () => {
  const s = scenario()
  s.targets.exported('Lamp')
  const inspect = await s.view()
  s.targets.release()
  expect(inspect([{ type: 'text', text: 'camera unavailable' }])).toBe(true)
  expect(s.timing.take()?.firstEntityPictureMs).toBeUndefined()
  expect(s.measures.finish()['view.preliminaryPicture']).toBeUndefined()
  expect(s.measures.finish()['view.preliminary']).toBe(1)
})

it('does not inspect after an abort and defaults to waiting for review', async () => {
  expect(experiment({}).earlyModelView).toBe(false)
  expect(experiment({ DCL_EARLY_MODEL_VIEW: '1' }).earlyModelView).toBe(true)
  const s = scenario()
  const abort = new AbortController()
  const view = s.view(abort.signal)
  abort.abort()
  s.targets.release()
  await expect(view).rejects.toMatchObject({ name: 'AbortError' })
  expect(s.measures.finish()['view.preliminary']).toBeUndefined()
})
