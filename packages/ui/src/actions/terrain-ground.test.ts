import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cardTerrain, freeTerrainName, groundFor, starterPending, terrainScript, TERRAIN_SCRIPT } from './terrain-ground'

const BLANK_SCRIPT = readFileSync(new URL('../../../kit/templates/blank/models/src/terrain.js', import.meta.url), 'utf8')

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
  })
})

describe('a new scene\'s starter ground', () => {
  // the Blank template ships this script; a theme click must replace that ground, not stack a second one on it
  it('is the card\'s meadow for a 4×4 scene', () => {
    expect(BLANK_SCRIPT).toBe(terrainScript('meadow', [64, 64], 11))
    expect(cardTerrain(BLANK_SCRIPT, [TERRAIN_SCRIPT])).toBe(true)
  })

  it('is built once: a scene that already has a terrain model never builds it again', () => {
    expect(starterPending([TERRAIN_SCRIPT, 'scene.json'])).toBe(true)
    expect(starterPending([TERRAIN_SCRIPT, 'models/terrain-f2bddd39.glb'])).toBe(false)
    expect(starterPending(['scene.json'])).toBe(false)
  })
})
