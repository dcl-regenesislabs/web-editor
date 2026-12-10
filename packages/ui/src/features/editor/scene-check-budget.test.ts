import { describe, expect, it } from 'vitest'
import { parcelLimits, type BudgetKey } from '../../scene-budget'
import { runSceneChecks, type SceneCheckBudget } from './scene-checks'
import { context } from './scene-check-fixtures'
import { materialsGrowthWarning } from './scene-check-budget'

const UNDER = { triangles: 0, entities: 0, bodies: 0, materials: 0, textures: 0, files: 0, megabytes: 0 }

function budget(parcels: number, used: Partial<typeof UNDER>): SceneCheckBudget {
  const limits = parcelLimits(parcels)
  const counts = { ...UNDER, ...used }
  const over = (Object.keys(limits) as BudgetKey[]).filter((key) => counts[key] > limits[key])
  return { parcels, used: counts, limits, over }
}

const overBudget = (b?: SceneCheckBudget) => runSceneChecks(context({ budget: b })).filter((f) => f.id === 'scene-over-budget')

describe('the parcel budget as a scene check', () => {
  it('warns about a scene over its materials, naming the count, the limit and what to do', () => {
    const b = budget(4, { materials: 82 })
    expect(b.limits.materials).toBe(46)
    expect(overBudget(b)).toEqual([{
      id: 'scene-over-budget',
      level: 'warning',
      title: '82 materials (46 recommended)',
      detail: expect.stringContaining('Reuse existing model files')
    }])
  })

  it('reports each metric over its limit, and the file limit as the one Genesis City enforces', () => {
    const found = overBudget(budget(1, { triangles: 10_001, files: 201 }))
    expect(found.map((f) => f.title)).toEqual(['10001 triangles (10000 recommended)', 'Genesis City file limit exceeded (201 of 200)'])
    expect(found[1].detail).toContain('Genesis City refuses the deployment')
    expect(found.every((f) => f.level === 'warning')).toBe(true)
  })

  it('keeps the workshop triangle overage and other rendering recommendations separate from land size', () => {
    const found = overBudget(budget(4, { triangles: 44_842, entities: 1000, bodies: 2000, textures: 30 }))
    expect(found.map(f => f.title)).toContain('44842 triangles (40000 recommended)')
    expect(found).toHaveLength(4)
    for (const finding of found) {
      expect(finding.detail).toContain('target devices')
      expect(finding.detail).not.toMatch(/add parcels|expand the scene/)
    }
  })

  it('says nothing for a scene within budget, or one it could not count', () => {
    expect(overBudget(budget(4, { materials: 46 }))).toEqual([])
    expect(overBudget(undefined)).toEqual([])
  })
})

describe('the materials warning a build carries', () => {
  it('speaks when the build takes the scene over the limit or further over it', () => {
    expect(materialsGrowthWarning(budget(4, { materials: 45 }), budget(4, { materials: 50 }))).toMatch(/^The scene now has 50 of its 46 materials\. Reuse existing model files/)
    expect(materialsGrowthWarning(budget(4, { materials: 50 }), budget(4, { materials: 52 }))).toMatch(/52 of its 46/)
  })

  it('stays quiet under the limit, and for a rebuild that adds none', () => {
    expect(materialsGrowthWarning(budget(4, { materials: 40 }), budget(4, { materials: 46 }))).toBeNull()
    expect(materialsGrowthWarning(budget(4, { materials: 50 }), budget(4, { materials: 50 }))).toBeNull()
  })
})
