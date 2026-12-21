import { expect, it } from 'vitest'
import { modelTargets } from './model-targets.ts'

it('resolves the actual names and placement IDs independently, and frees pending waits on abort', async () => {
  const models = modelTargets()
  models.reserve(['House', 'Tree'])
  const house = models.wait(' house ')
  expect(house).toBeDefined()
  models.identify(new Map([['House', '512']]))
  expect(models.wait('512')).toBe(house)
  expect(models.wait('missing')).toBeUndefined()
  const tree = models.wait('Tree')
  models.release(['House'])
  await house
  expect(models.wait('512')).toBeUndefined()
  expect(models.names()).toEqual(['Tree'])
  models.release()
  await tree
  expect(models.names()).toEqual([])
})

it('opens inspection on export but keeps the inspected order pending until its last edit', async () => {
  const models = modelTargets()
  models.reserve(['House', 'Tree'])
  models.reserve(['Bridge'])
  models.identify(new Map([['Tree', '512']]))
  const picture = models.wait('512')
  models.exported('Tree')
  await picture
  expect(models.beforeBuild()).toBeUndefined()
  expect(models.inspection('512')).toEqual({ preliminary: true, inProgress: true, standIns: ['House', 'Bridge'] })
  expect(models.names()).toEqual(['House', 'Tree', 'Bridge'])
  const remaining = models.beforeBuild()
  models.release(['Tree'])
  expect(models.beforeBuild()).toBeDefined()
  models.release(['House'])
  await remaining
  expect(models.beforeBuild()).toBeUndefined()
  expect(models.names()).toEqual(['Bridge'])
  models.reserve(['Tree'])
  expect(models.inspection('Tree').preliminary).toBe(false)
  expect(models.beforeBuild()).toBeUndefined()
})

it('unblocks a build on cancellation even if the review never finishes', async () => {
  const models = modelTargets()
  models.reserve(['Tree'])
  models.exported('Tree')
  models.inspection('Tree')
  const build = models.beforeBuild()
  expect(build).toBeDefined()
  models.release()
  await build
  expect(models.names()).toEqual([])
})
