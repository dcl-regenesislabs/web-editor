import { describe, expect, it } from 'vitest'
import { freeTerrainName, groundFor } from './terrain-ground'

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
})
