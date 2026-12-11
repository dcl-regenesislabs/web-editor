import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { inspectModel } from '../model-info'
import { cardTerrain, cardTerrainModel, groundFor, terrainScript } from './terrain-ground'

const BLANK = new URL('../../../kit/templates/blank/', import.meta.url)

describe('the Terrain card', () => {
  it('covers the box around every parcel, from its lowest corner', () => {
    // an L of three parcels, one west of the base parcel
    const ground = groundFor([{ x0: 0, x1: 16, z0: 0, z1: 16 }, { x0: -16, x1: 0, z0: 0, z1: 16 }, { x0: 0, x1: 16, z0: 16, z1: 32 }])
    expect(ground).toEqual({ corner: { x: -16, z: 0 }, size: [32, 32] })
  })

  it('rebuilds its own script in place, but not one someone rewrote', () => {
    expect(cardTerrain(terrainScript('snow', [64, 64], 3))).toBe(true)
    expect(cardTerrain('const t = addons.terrain({ size: [64, 64], areas: [] })')).toBe(false)
    // the header invites edits, so an edit below it, or a note added to it, must keep the script from being overwritten
    const card = terrainScript('snow', [64, 64], 3)
    expect(cardTerrain(card.replace('boulders: 10', 'boulders: 40'))).toBe(false)
    expect(cardTerrain(`${card}root.add(new THREE.Mesh())\n`)).toBe(false)
    expect(cardTerrain(card.replace(').\n', '). Mine now.\n'))).toBe(false)
    expect(cardTerrain(card.replace(/\n/g, '\r\n'))).toBe(true)
  })

  // written once and frozen: a card terrain must stay rebuildable whatever the card writes later
  it('rebuilds a script a card of another format wrote, as long as nobody edited it', () => {
    const older = "// Ground for the whole scene, from the Terrain card (ea455fbd).\nconst t = addons.terrain({ size: [32, 32], seed: 4, theme: 'desert' })\nroot.add(t.group)\n"
    expect(cardTerrain(older)).toBe(true)
    expect(cardTerrain(older.replace('seed: 4', 'seed: 5'))).toBe(false)
  })

  // an entity someone else named "Terrain" (a sign, a trigger) must never have its model replaced
  it('rebuilds only an entity that shows the terrain it built', () => {
    expect(cardTerrainModel({ src: 'models/terrain-f2bddd39.glb' })).toBe(true)
    expect(cardTerrainModel({ src: `models/terrain-f2bddd39-optimized-${'a'.repeat(64)}.glb` })).toBe(true)
    expect(cardTerrainModel({ src: 'models/house-f2bddd39.glb' })).toBe(false)
    expect(cardTerrainModel(undefined)).toBe(false)
  })
})

// The web shell copies the template's model and the shared materials it points at into a new scene; a model the
// template does not ship, or an image that is not a published material, would open a scene on a missing ground.
it('a new Blank scene opens on the card\'s ground, with every file it needs', () => {
  expect(cardTerrain(readFileSync(new URL('models/src/terrain.js', BLANK), 'utf8'))).toBe(true)
  const composite = readFileSync(new URL('assets/scene/main.composite', BLANK), 'utf8')
  const src = /"src": "(models\/terrain-[0-9a-f]{8}\.glb)"/.exec(composite)?.[1]
  expect(src).toBeDefined()
  expect(cardTerrainModel({ src })).toBe(true)
  const images = inspectModel(readFileSync(new URL(src!, BLANK))).sharedImages
  expect(images.length).toBeGreaterThan(0)
  for (const uri of images) expect(existsSync(new URL(`../three/${uri}`, import.meta.url)), uri).toBe(true)
})
