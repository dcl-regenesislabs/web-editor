import { describe, expect, it } from 'vitest'
import { projectInert, restoreInert } from '@scene/inert'
import { CUSTOM_ASSET_COMPONENT, INERT_COMPONENT, type PrefabSnapshot } from '../../prefabs/format'
import { arenaPrefab, context, entityScripts, scriptRow, transform, zombiePrefab } from './scene-check-fixtures'
import { runSceneChecks } from './scene-checks'

const spawner = 'src/scripts/Director.ts'
const script = 'src/scripts/Patrol.ts'
const code = "import { pool as openPool } from './runtime/spawner'; function spawn() { openPool(this.enemy, 'seeded') }"
const source = { [INERT_COMPONENT]: {}, [CUSTOM_ASSET_COMPONENT]: { assetId: zombiePrefab.data.id } }
const director = (id: string) => entityScripts([scriptRow(spawner, { enemy: { type: 'prefab', value: id } })])
const scene: PrefabSnapshot = { '512': { ...source, ...entityScripts([scriptRow(script)]) }, '600': director(zombiePrefab.data.id) }
function findings(snapshot = scene, scripts = { [spawner]: code }) {
  return runSceneChecks(context({ prefabs: [zombiePrefab, arenaPrefab], snapshot, scripts })).filter(f => f.id === 'uncaptured-spawn-script')
}

describe('behavior attached after capturing a spawn-only prefab', () => {
  it('names the script absent from the live spawner’s copies, resolving independent bindings of the same director', () => {
    const reopened = projectInert({ ...scene, '9': director(arenaPrefab.data.id) })
    expect(reopened['512']['asset-packs::Script']).toBeUndefined()
    restoreInert(reopened)
    const found = findings(reopened)
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ level: 'blocker', entityId: '512', folder: zombiePrefab.folder })
    expect(found[0].detail).toContain(script)
    expect(found[0].detail).toContain('{"from":"512","refresh":true}')
  })

  it('accepts a script bundled under its prefab-relative path', () => {
    expect(findings({ ...scene, '512': { ...source, ...entityScripts([scriptRow('src/scripts/zombie-brain.ts')]) } })).toEqual([])
  })

  it('accepts a behavior added to a visible instance, dormant source or a source used only by an inert spawner', () => {
    expect(findings({ ...scene, '512': { ...scene['512'], [INERT_COMPONENT]: undefined } })).toEqual([])
    expect(findings({ '512': scene['512'] })).toEqual([])
    expect(findings({ ...scene, '600': { ...scene['600'], [INERT_COMPONENT]: {} } })).toEqual([])
    expect(findings(scene, { [spawner]: 'export function start() {}' })).toEqual([])
  })

  it('checks owned children without attributing nested instances to the outer prefab', () => {
    const child = { Transform: transform(undefined, 512), ...entityScripts([scriptRow(script)]) }
    expect(findings({ ...scene, '512': source, '513': child })[0]?.entityId).toBe('512')
    expect(findings({ ...scene, '512': source, '513': { ...child, [CUSTOM_ASSET_COMPONENT]: { assetId: arenaPrefab.data.id } } })).toEqual([])
  })
})
