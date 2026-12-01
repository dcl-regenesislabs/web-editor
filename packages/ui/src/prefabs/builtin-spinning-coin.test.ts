// Guards the Spinning Coin prefab: the kit facts it shares with the Spawner are in
// builtin-kit.test.ts, the generic sweep in builtin.test.ts; this covers what its
// script and its guide are written against, and its pure arithmetic.
import { describe, expect, it } from 'vitest'
import { getScriptParams } from '../script/parser'
import { readPrefabFile as read } from './builtin-fixtures'
import { ASSET_PATH_TOKEN, SCRIPT_COMPONENT, isRecord, parsePrefabComposite, prefabLayout } from './format'
import { nextSpin, respawnDelay } from '../../../desktop/prefabs/spinning-coin/scripts/pure/coin'

const FOLDER = 'spinning-coin'
const SCRIPT = `${FOLDER}/scripts/spinning-coin.ts`

describe('the spinning coin', () => {
  const composite = parsePrefabComposite(read(`${FOLDER}/composite.json`), FOLDER)
  const component = (name: string): unknown => composite.components.find((c) => c.name === name)?.data['0']?.json
  const source = read(SCRIPT)

  it('is one upright coin whose drop point places it', () => {
    const layout = prefabLayout(composite)
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    expect(layout.entities[0].transform?.position).toBeUndefined()
    expect(layout.entities[0].transform?.rotation).toEqual({ x: 0.7071068, y: 0, z: 0, w: 0.7071068 })
  })

  // The click lands on a pointer-only collider (mask 1): a physics one would stop
  // the player walking through a coin.
  it('is clickable without blocking the player', () => {
    const collider = component('core::MeshCollider')
    expect(isRecord(collider) && collider.collisionMask).toBe(1)
  })

  it('ships its chime, silent until collected', () => {
    expect(component('core::AudioSource')).toEqual({
      audioClipUrl: `${ASSET_PATH_TOKEN}/sounds/coin.wav`,
      playing: false,
      loop: false,
      volume: 1
    })
  })

  it('points at the coin script with a layout stub placement fills in', () => {
    const script = component(SCRIPT_COMPONENT)
    const value = isRecord(script) && Array.isArray(script.value) ? script.value : []
    expect(value).toEqual([
      { path: `${ASSET_PATH_TOKEN}/scripts/spinning-coin.ts`, priority: 0, layout: '{"params":{},"actions":[]}' }
    ])
  })

  it('exposes respawn and spinSpeed with the defaults the guide names', () => {
    const { params, error } = getScriptParams(source)
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual(['respawn', 'spinSpeed'])
    expect(params.respawn.value).toBe(10)
    expect(params.spinSpeed.value).toBe(90)
  })

  // Every coin adds to the one count, and the shared HUD layout draws the line
  // beside the other UI prefabs instead of claiming the renderer.
  it('counts on one shared key in the shared HUD layout, on the client only', () => {
    expect(source).toContain("const TALLY_KEY = '__dclSpinningCoin_v1'")
    expect(source).toContain("mountStatusHud('top right'")
    expect(source).not.toContain('setUiRenderer')
    expect(source).toContain('if (isServer()) return')
  })

  it('spins by degrees per second and wraps the angle', () => {
    expect(nextSpin(0, 90, 1)).toBe(90)
    expect(nextSpin(350, 90, 0.5)).toBe(35)
    expect(nextSpin(10, -90, 1)).toBe(280)
    expect(nextSpin(0, 0, 5)).toBe(0)
  })

  it('brings a coin back at once for a respawn typed as nonsense', () => {
    expect(respawnDelay(10)).toBe(10)
    expect(respawnDelay(0)).toBe(0)
    expect(respawnDelay(-3)).toBe(0)
    expect(respawnDelay(Number.NaN)).toBe(0)
  })
})
