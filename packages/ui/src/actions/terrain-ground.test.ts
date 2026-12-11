import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cardTerrain, cardTerrainModel, freeTerrainName, groundFor, terrainScript, TERRAIN_SCRIPT } from './terrain-ground'

const STARTER = readFileSync(new URL('../../../kit/templates/blank/models/src/starter-ground.js', import.meta.url), 'utf8')

describe('the Terrain card', () => {
  it('covers the box around every parcel, from its lowest corner', () => {
    // an L of three parcels, one west of the base parcel
    const ground = groundFor([{ x0: 0, x1: 16, z0: 0, z1: 16 }, { x0: -16, x1: 0, z0: 0, z1: 16 }, { x0: 0, x1: 16, z0: 16, z1: 32 }])
    expect(ground).toEqual({ corner: { x: -16, z: 0 }, size: [32, 32] })
  })

  it('never overwrites a model script already on disk', () => {
    expect(freeTerrainName(['models/src/house.js'])).toBe('Terrain')
    expect(freeTerrainName(['models/src/terrain.js', 'models/src/terrain-2.js'])).toBe('Terrain 3')
  })

  it('rebuilds its own script in place, but not one someone rewrote', () => {
    expect(cardTerrain(terrainScript('snow', [64, 64], 3), [TERRAIN_SCRIPT])).toBe(true)
    expect(cardTerrain('const t = addons.terrain({ size: [64, 64], areas: [] })', [TERRAIN_SCRIPT])).toBe(false)
    // the header invites edits, so an edit below it must keep the script from being overwritten
    const card = terrainScript('snow', [64, 64], 3)
    expect(cardTerrain(card.replace('boulders: 10', 'boulders: 40'), [TERRAIN_SCRIPT])).toBe(false)
    expect(cardTerrain(`${card}root.add(new THREE.Mesh())\n`, [TERRAIN_SCRIPT])).toBe(false)
  })

  // written once and frozen: a card terrain must stay rebuildable whatever the card writes later
  it('rebuilds a script a card of another format wrote, as long as nobody edited it', () => {
    const older = "// Ground for the whole scene, from the Terrain card (ea455fbd).\nconst t = addons.terrain({ size: [32, 32], seed: 4, theme: 'desert' })\nroot.add(t.group)\n"
    expect(cardTerrain(older, [TERRAIN_SCRIPT])).toBe(true)
    expect(cardTerrain(older.replace('seed: 4', 'seed: 5'), [TERRAIN_SCRIPT])).toBe(false)
  })

  // an entity someone else named "Terrain" (a sign, a trigger) must never have its model replaced
  it('rebuilds only an entity that shows a terrain it built', () => {
    expect(cardTerrainModel({ src: 'models/terrain-f2bddd39.glb' })).toBe(true)
    expect(cardTerrainModel({ src: 'models/terrain-2-0a1b2c3d.glb' })).toBe(true)
    expect(cardTerrainModel({ src: `models/terrain-f2bddd39-optimized-${'a'.repeat(64)}.glb` })).toBe(true)
    expect(cardTerrainModel({ src: 'models/house-f2bddd39.glb' })).toBe(false)
    expect(cardTerrainModel(undefined)).toBe(false)
  })
})

// the Blank template ships this; once built into TERRAIN_SCRIPT, a theme click must rebuild that ground, not stack another
it('a new scene\'s starter ground is the card\'s meadow for a 4×4 scene', () => {
  expect(STARTER).toBe(terrainScript('meadow', [64, 64], 11))
  expect(cardTerrain(STARTER, [TERRAIN_SCRIPT])).toBe(true)
})
