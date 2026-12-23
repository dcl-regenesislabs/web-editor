import { expect, it } from 'vitest'
import { planDistrict, districtSample } from '../../../contract/src/district.ts'
import { STREW_TRIANGLES } from '../../../contract/src/model-budget.ts'
import { districtDirection } from './district.ts'
import { districtSites, siteModels } from './district-sites.ts'

const input = { seed: 7, alignedEntry: true, custom: { ground: '#8ac0a0', path: '#e0c8a0', sky: { zenith: '#101828', horizon: '#c05020' } } }
const trees = [[10, 1, 10], [50, 2, 30], [12, 0.5, 40]]
const sites = () => districtSites(planDistrict(input), { trees, layers: [{ stats: { triangles: 20_000 } }] })
const kit = [
  { into: 'Tower', brief: 'tower', site: 'lots' as const },
  { into: 'Hut', brief: 'hut', site: 'lots' as const },
  { into: 'Coral', brief: 'coral', site: 'trees' as const },
  { into: 'Lamp', brief: 'lamp', site: 'lamps' as const },
  { into: 'Dressing', brief: 'dressing', site: 'cover' as const },
  { into: 'Statue', brief: 'statue', at: [32, 0, 46] }
]

it('shares every lot between the buildings, each facing the path, within the scene budget', () => {
  const plan = planDistrict(input)
  const { placements, taken } = siteModels(kit, sites())
  const [tower, hut, coral, lamp, dressing, statue] = placements
  expect(statue).toBeUndefined()
  expect(taken).toEqual(['lots', 'trees', 'lamps', 'cover'])
  const homes = [tower!, hut!].flatMap((p) => [{ at: p.at, face: p.face! }, ...p.also!])
  expect(homes).toHaveLength(plan.lots.length)
  expect(new Set(homes.map((h) => h.at.join())).size).toBe(plan.lots.length)
  for (const { at, face } of homes) {
    const path = districtSample(plan.route, at[2]).x
    const beside = Math.abs(at[0] - path) - Math.abs(face[0] - path)
    if (face[2 - 1] === at[2]) expect(beside).toBeGreaterThan(0.9)
  }
  const copies = (p: typeof tower) => 1 + (p!.also?.length ?? 0)
  const spent = [tower, hut, coral, lamp, dressing].reduce((sum, p) => sum + p!.triangles * copies(p), 0)
  expect(spent + 20_000).toBeLessThan(160_000 * 0.9)
  expect(dressing!.brief).not.toContain(JSON.stringify(plan.spec))
  expect(dressing!.brief).toContain('const variants')
})

it('shares the same canopy spots and triangle budget across different silhouettes', () => {
  const one = siteModels([kit[2]], sites()).placements[0]!
  const pair = siteModels([kit[2], { ...kit[2], into: 'Fan' }], sites()).placements
  const positions = (piece: typeof one) => [piece.at, ...piece.also!.map(copy => copy.at)]
  expect(pair.flatMap(piece => positions(piece!)).sort()).toEqual(positions(one).sort())
  expect(pair.map(piece => positions(piece!).length)).toEqual([2, 1])
  expect(pair.map(piece => piece!.triangles)).toEqual([one.triangles, one.triangles])
})

it('keeps a site for one set of pieces and explains what it cannot place', () => {
  const district = sites()!
  expect(() => siteModels(kit, undefined)).toThrow('custom district')
  expect(() => siteModels([{ ...kit[0], at: [1, 0, 1] }], district)).toThrow('Omit at')
  expect(() => siteModels(Array.from({ length: 4 }, (_, i) => ({ into: 'Coral ' + i, brief: 'c', site: 'trees' as const })), district)).toThrow('3 trees for 4')
  district.used.add('lots')
  expect(() => siteModels(kit, district)).toThrow('already have')
  expect(districtSites(planDistrict({ seed: 7 }), { trees })).toBeUndefined()
})

it('never asks for more dressing than a script may strew, however large the land', () => {
  const plan = planDistrict({ ...input, width: 192, depth: 192 })
  const [dressing] = siteModels([kit[4]], districtSites(plan, { trees })).placements
  expect(dressing!.triangles).toBe(STREW_TRIANGLES)
})

it('offers the sites of a world whose weather failed, and none when its ground did', () => {
  const failed = { art: input, spawnApplied: false }
  expect(districtDirection(JSON.stringify({ ...failed, trees, sites: { trees: 3 } }))?.sites?.spots.trees).toHaveLength(3)
  expect(districtDirection(JSON.stringify(failed))).toBeUndefined()
})

it('spends the same budget whether the kit comes in one call or several', () => {
  const district = sites()!
  const spent = (models: typeof kit) => siteModels(models, district).placements.reduce((sum, p) => sum + (p ? p.triangles * (1 + (p.also?.length ?? 0)) : 0), 0)
  const apart = [kit.slice(0, 2), kit.slice(2, 3), kit.slice(3, 4), kit.slice(4, 5)].reduce((sum, part) => sum + spent(part), 0)
  expect(apart).toBe(spent(kit))
  expect(apart).toBeLessThanOrEqual(district.budget * 1.01)
})

it('stands lamps on the ground the editor measured', () => {
  const plan = planDistrict(input)
  const spots = districtSites(plan, { trees, lamps: [[0, 1.37, 0]] })!.spots.lamps
  expect(spots[0].at[1]).toBe(1.37)
})
