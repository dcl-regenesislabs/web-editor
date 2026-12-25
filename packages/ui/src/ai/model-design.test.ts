import { expect, it } from 'vitest'
import { encodeSceneDesign, SCENE_DESIGN_PATH } from '@dcl-editor/contract'
import { sha256Hex } from '../prefabs/hashes'
import { designKeys, designValues, observeDesign } from '../three/design-inputs'
import { changedModels, modelBinding } from './model-design'

const encode = (text: string) => new TextEncoder().encode(text)
const design = { settings: { seconds: 10, gates: [{ width: 3 }] }, course: { width: 2 } }

async function example() {
  const bytes = encode('gate model')
  const model = 'models/gate-' + (await sha256Hex(bytes)).slice(0, 8) + '.glb'
  const script = 'models/src/gate.js'
  const source = encode('const { gates } = addons.sceneDesign.settings')
  const files = new Map([[model, bytes], [script, source], [SCENE_DESIGN_PATH, encode(encodeSceneDesign(design))]])
  const targets = new Map([[model, '512']])
  const link = await modelBinding(model, 'Gate', script, await sha256Hex(source), 'high', design, ['settings.gates'])
  return { files, targets, model, script, link, change() {
    files.set(SCENE_DESIGN_PATH, encode(encodeSceneDesign({ ...design, settings: { gates: [{ width: 4 }] } })))
  } }
}

it('selects models by the fields actually read, including optional fields, aliases and enumeration', () => {
  const tracked = observeDesign(design)
  const settings = tracked.design?.settings as Record<string, unknown>
  const { gates } = settings
  expect(gates).toEqual(design.settings.gates)
  expect(settings.bonus).toBeUndefined()
  expect(tracked.keys).toEqual(new Set(['settings.gates', 'settings.bonus']))
  const keys = designKeys([...tracked.keys])
  const changed = { ...design, settings: { ...design.settings, seconds: 15 } }
  expect(designValues(changed, keys)).toEqual(designValues(design, keys))
  expect(designValues({ settings: { ...design.settings, bonus: 1 } }, keys)).not.toEqual(designValues(design, keys))
  expect(Object.keys(settings)).toEqual(['seconds', 'gates'])
  expect(tracked.keys.has('settings')).toBe(true)
  expect(tracked.design?.course).toEqual(design.course)
  expect(tracked.keys.has('course')).toBe(true)
  expect(designKeys(['settings.gates', 2])).toEqual(['*'])
})

it('rebuilds only equipment that reads a changed action, even when controls and strokes share a name', () => {
  const wheel = { grips: [{ at: [.2, 1.22, .42] }] }
  const source = { controls: { 'helm-turn': wheel, slide: {} }, strokes: { 'helm-turn': {} } }
  const tracked = observeDesign(source)
  const controls = tracked.design!.controls as typeof source.controls
  expect(controls['helm-turn']).toBe(wheel)
  const keys = designKeys([...tracked.keys])
  expect(keys).toEqual(['controls.helm-turn'])
  const initial = designValues(source, keys)
  expect(designValues({ controls: { 'helm-turn': wheel } }, keys)).toBe(initial)
  expect(designValues({ ...source, controls: { 'helm-turn': { grips: [] } } }, keys)).not.toBe(initial)
  expect(designValues({ strokes: source.strokes }, keys)).not.toBe(initial)
  expect(Object.keys(controls)).toHaveLength(2)
  expect(tracked.keys.has('controls')).toBe(true)
})

it('links old model scripts on an edit, then skips unrelated changes across reloads', async () => {
  const { files, targets, model, script, link, change } = await example()
  expect(await changedModels(files, targets, false)).toEqual([])
  expect(await changedModels(files, targets, true)).toMatchObject([{ into: '512', model, script }])
  files.set(link.path, link.bytes)
  files.set(SCENE_DESIGN_PATH, encode(encodeSceneDesign({ ...design, settings: { ...design.settings, seconds: 20 } })))
  expect(await changedModels(new Map(files), targets, true)).toEqual([])
  change()
  expect(await changedModels(files, new Map(), true)).toEqual([])
  expect(await changedModels(new Map(files), targets, false)).toMatchObject([{ into: '512', model, detail: 'high', script }])
})

it.each(['script', 'model', 'missing', 'optimized', 'binding'])('protects a separately changed %s', async kind => {
  const { files, targets, model, script, link, change } = await example()
  files.set(link.path, link.bytes)
  change()
  if (kind === 'script') files.set(script, encode('edited'))
  if (kind === 'model') files.set(model, encode('edited'))
  if (kind === 'missing') files.delete(script)
  if (kind === 'binding') files.set(link.path, encode('{'))
  if (kind === 'optimized') {
    targets.clear()
    targets.set(model.replace('.glb', '-optimized-' + 'b'.repeat(64) + '.glb'), '512')
  }
  await expect(changedModels(files, targets, true)).rejects.toThrow('buildModel')
})
