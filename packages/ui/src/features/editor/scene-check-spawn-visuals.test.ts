import { expect, it } from 'vitest'
import { projectInert, restoreInert } from '@scene/inert'
import { CUSTOM_ASSET_COMPONENT, INERT_COMPONENT, type PrefabSnapshot } from '../../prefabs/format'
import { arenaPrefab, composite, context, transform } from './scene-check-fixtures'
import { runSceneChecks } from './scene-checks'

const root = { [INERT_COMPONENT]: {}, [CUSTOM_ASSET_COMPONENT]: { assetId: arenaPrefab.data.id }, MeshCollider: {} }
const child = { Transform: transform(undefined, 512), GltfContainer: { src: 'models/pilot.glb' }, Animator: { states: [{ clip: 'Float' }] } }
const scene = { '512': root, '513': child }
function findings(snapshot: PrefabSnapshot, src = '') {
  const saved = composite([{ name: 'core::GltfContainer', data: { '513': { json: { src } } } }])
  const prefabs = [{ ...arenaPrefab, composite: saved }]
  return runSceneChecks(context({ snapshot, prefabs })).filter(f => f.id === 'uncaptured-spawn-visual')
}

it('blocks a spawn-only snapshot left invisible after an animated model landed, even after reopening', () => {
  const reopened = projectInert(scene)
  restoreInert(reopened)
  const found = findings(reopened)
  expect(found).toMatchObject([{ level: 'blocker', entityId: '512', folder: arenaPrefab.folder }])
  expect(found[0].detail).toContain('{"from":"512","refresh":true}')
  expect(findings(reopened, '{assetPath}/models/pilot.glb')).toEqual([])
})

it('catches primitive sources but allows intentional triggers, ordinary instances and nested prefabs', () => {
  expect(findings({ '512': { ...root, MeshRenderer: { mesh: { $case: 'box' } } } })).toHaveLength(1)
  expect(findings({ '512': root })).toEqual([])
  expect(findings({ ...scene, '512': { ...root, [INERT_COMPONENT]: undefined } })).toEqual([])
  expect(findings({ ...scene, '513': { ...child, [CUSTOM_ASSET_COMPONENT]: { assetId: 'nested' } } })).toEqual([])
})
