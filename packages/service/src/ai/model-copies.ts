import type { ModelCopy } from '../../../contract/src/model-placement.ts'
import type { TargetSpec } from './prefab-plan.ts'

export type CopyTarget = ModelCopy & { at?: number[]; area?: string; face?: number[] }
type CopiedModel = TargetSpec & { site?: string; also?: (string | CopyTarget)[] }

/** Every new target of a batch: its models and the copies placed with them. */
export function placementTargets(models: CopiedModel[]): TargetSpec[] {
  const targets: TargetSpec[] = [...models]
  for (const model of models) {
    for (const [index, copy] of (model.also ?? []).entries()) {
      if (typeof copy === 'string') continue
      const { into, at, area, face } = copy
      if (at === undefined && area === undefined && face === undefined) continue
      if (!at || model.script || model.nearSpawn) throw Error('Use at on each new copy. Omit copy placements for revisions and nearSpawn.')
      if (/^\d+$/.test(into)) throw Error(`Omit at for the existing target ${into}: a placed copy is a new entity with its own name.`)
      // a copy sits in the same frame as its model: under a parent, at is local to it
      const canopyScale = model.site === 'trees' ? 0.72 + (index * 17 % 28) / 100 : undefined
      targets.push({ into, at, area, face, parent: model.parent, copyOf: model.into, canopyScale })
    }
  }
  return targets
}

/** The copies whose targets exist, by id. */
export function resolvedCopies(copies: (string | CopyTarget)[], ids: ReadonlyMap<string, string>) {
  return copies.flatMap<string | ModelCopy>(copy => {
    if (typeof copy === 'string' || !copy.at) return [copy]
    const into = ids.get(copy.into)
    return into ? [{ into, collisions: copy.collisions }] : []
  })
}
