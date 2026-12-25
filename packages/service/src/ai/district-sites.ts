import { object } from '../../../contract/src/assistant.ts'
import { STREW_TRIANGLES } from '../../../contract/src/model-budget.ts'
import { districtLamps, type DistrictPlan } from '../../../contract/src/district.ts'

export const SITES = ['lots', 'trees', 'lamps', 'cover'] as const
export type Site = (typeof SITES)[number]
interface Spot { at: number[]; face: number[]; width?: number; depth?: number }
export interface DistrictSites {
  spots: Record<Exclude<Site, 'cover'>, Spot[]>
  spec: DistrictPlan['spec']
  budget: number
  pending: Set<Site>
  used: Set<Site>
}

// the ground and the placed pieces get this much of the scene's triangles; a landmark and a few characters need the rest
const PLACED = 0.65
const SHARE: Record<Site, number> = { lots: 0.52, trees: 0.26, lamps: 0.07, cover: 0.15 }
const PER_PARCEL = 10_000
const round = (n: number) => Math.round(n * 100) / 100

/** The free spots of a custom district: what stands there is up to the models commissioned for it. */
export function districtSites(plan: DistrictPlan, result: Record<string, unknown>): DistrictSites | undefined {
  const { spec, lots } = plan
  if (!spec.custom) return
  const points = (value: unknown) => (Array.isArray(value) ? value : []).filter((p): p is number[] =>
    Array.isArray(p) && p.length === 3 && p.every(Number.isFinite))
  const trees = points(result.trees)
  const lamps = points(result.lamps)
  const layers: unknown[] = Array.isArray(result.layers) ? result.layers : []
  const ground = layers.reduce<number>((sum, layer) =>
    sum + (object(layer) && object(layer.stats) && typeof layer.stats.triangles === 'number' ? layer.stats.triangles : 0), 0)
  return {
    spec, pending: new Set(), used: new Set(),
    budget: Math.max(20_000, (spec.width / 16) * (spec.depth / 16) * PER_PARCEL * PLACED - ground),
    spots: {
      lots: lots.map(({ x, z, height, yaw, width, depth }) => ({
        at: [round(x), round(height), round(z)], face: [round(x - Math.sin(yaw)), round(z - Math.cos(yaw))], width, depth
      })),
      trees: trees.map(([x, y, z], i) => ({ at: [x, y - 0.05, z], face: [round(x + Math.cos(i * 2.4)), round(z + Math.sin(i * 2.4))] })),
      // a world built before the ground reported them has only the path's heights
      lamps: districtLamps(plan).map(({ x, y, z, faceX, faceZ }, i) => ({ at: [round(x), lamps[i]?.[1] ?? round(y), round(z)], face: [round(faceX), round(faceZ)] }))
    }
  }
}

interface SitedModel {
  into: string; brief: string; site?: Site; at?: unknown; area?: unknown; face?: unknown; parent?: unknown; nearSpawn?: unknown; script?: string
  also?: unknown; triangles?: number; collisions?: 'none' | 'model'; placePrefab?: unknown
}
interface Placement {
  at: number[]; face?: number[]; brief: string; triangles: number; collisions?: 'none' | 'model'
  cover?: Cover
  also?: { into: string; at: number[]; face: number[]; collisions?: 'none' | 'model' }[]
}

export interface Cover { spec: DistrictPlan['spec']; seed: number; triangles: number }

export function placedSource(code: string, cover?: Cover): string {
  if (!cover) return code
  const { spec, seed, triangles } = cover
  return code + '\n;addons.strew(root, variants, ' + JSON.stringify(spec) + ', ' + JSON.stringify({ count: 600, near: 0.75, seed, triangles }) + ')'
}

/** The spots, footprint and share of the scene's triangles of each model that names a site, by its row. */
export function siteModels(models: SitedModel[], sites: DistrictSites | undefined): { placements: (Placement | undefined)[]; taken: Site[] } {
  const wanted = [...new Set(models.flatMap((m) => m.site ?? []))]
  if (!wanted.length) return { placements: [], taken: [] }
  if (!sites) throw Error('site needs a custom district. Build its ground first, or give at.')
  // over every kind this land has, so a kit sent in several calls costs no more than one
  const total = SITES.reduce((sum, site) => sum + (site === 'cover' || sites.spots[site].length ? SHARE[site] : 0), 0)
  const placements = models.map((model): Placement | undefined => {
    const { site } = model
    if (!site) return
    if ([model.at, model.area, model.face, model.parent, model.nearSpawn, model.script, model.also, model.placePrefab].some((v) => v !== undefined) || /^\d+$/.test(model.into)) {
      throw Error(`site places "${model.into}" and its copies as new targets. Omit at, face, also, parent and script with it. Correct a built piece by its script without site.`)
    }
    if (sites.pending.has(site)) throw Error(`Already placing the ${site}. Wait for that order to finish.`)
    if (sites.used.has(site)) throw Error(`The ${site} already have their pieces. Refine those by script, or place more with at.`)
    const peers = models.filter((m) => m.site === site)
    const share = sites.budget * (SHARE[site] / total)
    if (site === 'cover') {
      const triangles = Math.min(STREW_TRIANGLES, model.triangles ?? Math.round(share / peers.length))
      const areas = sites.spec.map?.areas.slice(0, 6).map(a => a.name)
      return {
        at: [0, 0, 0], collisions: 'none', triangles,
        cover: { spec: sites.spec, seed: peers.indexOf(model), triangles },
        brief: `${model.brief}\nDeclare const variants = [...] at script scope. Make 2 to 6 distinct clumps, each a THREE.Group standing on y=0 at its own origin, 0.5 to 1.2 m across. ` +
          'Vary silhouette, height and accents. Give each clump a base that reaches slightly below ground on slopes. Use about 15 to 50 triangles per clump and share up to 3 materials. ' +
          (areas ? `Echo local details in this order: ${JSON.stringify(areas)}. Each area favors its matching variant, but they mix. Face the interesting side toward -Z. ` : '') +
          'The editor appends the scatter call and places them around paths and buildings. Leave root empty. Do not call strew or return.'
      }
    }
    const spots = sites.spots[site].filter((_, i) => i % peers.length === peers.indexOf(model))
    if (!spots.length) throw Error(`This district has ${sites.spots[site].length} ${site} for ${peers.length} pieces. Commission fewer.`)
    const triangles = model.triangles ?? Math.max(200, Math.round(share / sites.spots[site].length))
    const size = site === 'lots'
      ? ` Keep its walls within ${round(Math.min(...spots.map((s) => s.width ?? 5)))} m along X and ${round(Math.min(...spots.map((s) => s.depth ?? 4)))} m along Z. The entrance faces -Z onto the path.`
      : site === 'lamps' ? ' It stands 0.8 m beside the path with its front at -Z. Keep it under 0.7 m wide.' : ' Keep it under 3.4 m across. It is seen from every side.'
    const [first, ...others] = spots
    return {
      at: first.at, face: first.face, triangles,
      also: others.map(({ at, face }, i) => ({ into: `${model.into} ${i + 2}`, at, face, ...(model.collisions ? { collisions: model.collisions } : {}) })),
      brief: `${model.brief}\nOrigin at the center of its base on the ground.${size} ${spots.length} copies stand in the scene, so build it in at most ${triangles} triangles: ` +
        'spend them on the silhouette and the parts seen from the path, with low segment counts on small or repeated parts. Share at most 5 materials across its parts.'
    }
  })
  return { placements, taken: wanted }
}
