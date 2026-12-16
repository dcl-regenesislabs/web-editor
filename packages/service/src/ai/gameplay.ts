import { Type } from '@earendil-works/pi-ai'
import { object } from '../../../contract/src/assistant.ts'
import type { SkillsComponent } from '../adapters/skills.ts'

const topics = ['route', 'encounter', 'weather', 'work', 'puzzle', 'discovery', 'social', 'motion', 'signals'] as const
type Topic = typeof topics[number]
const isTopic = (name: unknown): name is Topic => topics.some(topic => topic === name)

export const momentsSchema = Type.Array(Type.Object({
  kind: Type.Union(topics.map(name => Type.Literal(name))),
  outcome: Type.String({ minLength: 3, maxLength: 140, description: 'Trigger and perceptible result.' }),
  requested: Type.Boolean({ description: 'True for an explicit creator request. False for a design choice.' }),
  owner: Type.Optional(Type.String({ minLength: 1, maxLength: 100, description: 'Responsible script filename.' })),
  target: Type.Optional(Type.String({ minLength: 1, maxLength: 100, description: 'Exact planned model name if needed.' }))
}, { additionalProperties: false }), {
  minItems: 1, maxItems: 8, description: 'Cover each requested mechanic and effect. Use social for cooperation or competition. Naming an owner only routes advice. Start new scripts via modules in this plan.'
})

export interface Moment { kind: Topic; outcome: string; owner?: string; target?: string; requested?: boolean }

export function readMoments(value: unknown): Moment[] {
  if (!Array.isArray(value)) return []
  return value.filter((row): row is Moment => object(row) && isTopic(row.kind) && typeof row.outcome === 'string' && row.outcome.trim().length >= 3 &&
    row.outcome.length <= 140 && (row.owner === undefined || typeof row.owner === 'string' && row.owner.length <= 100) &&
    (row.target === undefined || typeof row.target === 'string' && row.target.length <= 100) &&
    (row.requested === undefined || typeof row.requested === 'boolean')).slice(0, 8)
}

export function assignMoments(plan: Record<string, unknown>): Moment[] {
  const models = Array.isArray(plan.models) ? plan.models.filter(object) : []
  const jobs = object(plan.modules) && Array.isArray(plan.modules.files) ? plan.modules.files.filter(object) : []
  const script = (name: string) => name.replace(/^src\/scripts\//, '').replace(/\.tsx?$/, '')
  return readMoments(plan.moments).map(moment => {
    const { owner, target } = moment
    const writers = owner ? jobs.filter(j => typeof j.path === 'string' && script(j.path) === script(owner)) : []
    const visuals = target && !models.some(m => m.into === target) ? models.filter(m =>
      (object(m.placePrefab) && m.placePrefab.name === target) || m.into === target + ' Visual' ||
      (Array.isArray(m.also) && m.also.some(copy => object(copy) && (copy.into === target || copy.rootName === target)))
    ) : []
    return {
      ...moment,
      ...(writers.length === 1 && typeof writers[0].path === 'string' ? { owner: writers[0].path } : {}),
      ...(visuals.length === 1 && typeof visuals[0].into === 'string' ? { target: visuals[0].into } : {})
    }
  })
}

type Job =
  | { role: 'coordinator' }
  | { role: 'art'; name: string; animated?: boolean }
  | { role: 'script'; name: string; runtime?: string[]; side?: 'Server' | 'Client' }
export type Guidance = (job: Job, moments?: Moment[], route?: boolean) => string

const byModule: Record<string, Topic> = {
  'runs.ts': 'route', 'carry.ts': 'work', 'enemies.ts': 'encounter', 'harm.ts': 'encounter', 'pure/encounter.ts': 'encounter',
  'propMotion.ts': 'motion', 'gameHud.tsx': 'signals',
  'hudKit.tsx': 'signals', 'hudLayout.tsx': 'signals', 'interactPrompt.ts': 'signals'
}

export function writerGuidance(skills: SkillsComponent, logger?: { info(message: string): void }, revision = () => 0): Guidance {
  const path = 'game-feel/techniques.md'
  let library: Map<string, string> | undefined
  return (job, moments = [], route = false) => {
    const started = performance.now()
    const art = job.role === 'art'
    const selected = new Set<Topic | 'display'>()
    if (job.role === 'script' && job.side) selected.add('social')
    if (job.role === 'script' && job.name.endsWith('.tsx')) selected.add('signals')
    const cues: string[] = []
    for (const moment of moments) {
      if (art) {
        if (moment.target === job.name) cues.push(moment.outcome)
      } else {
        if (job.role === 'script' && moment.owner && moment.owner !== job.name && 'src/scripts/' + moment.owner !== job.name) continue
        selected.add(moment.kind)
      }
    }
    if (art && (job.animated || cues.length)) selected.add('motion')
    if (job.role === 'script') {
      for (const name of job.runtime ?? []) if (Object.hasOwn(byModule, name)) selected.add(byModule[name])
    }
    if (route && (job.role === 'coordinator' || (job.role === 'script' && !job.name.endsWith('.tsx')))) selected.add('route')
    if (job.role === 'coordinator' && moments.some(m => m.owner)) {
      selected.add('signals')
      if (selected.has('work')) selected.add('display')
    }
    if (job.role === 'script' && job.side === 'Server') selected.delete('signals')
    if (!selected.size) {
      logger?.info(`assistant gameplay role=${job.role} revision=${revision()} sections=none chars=0`)
      return ''
    }
    if (!library) {
      const page: unknown = JSON.parse(skills.read(path))
      if (!object(page) || typeof page.content !== 'string' || page.nextOffset !== null) throw Error('Invalid gameplay reference')
      library = new Map([...page.content.matchAll(/^## (\w+)\n([^\n]+)/gm)].map(([, id, text]) => [id, text]))
    }
    const sent: string[] = []
    const budget = art ? 640 : 1050
    let guidance = cues.join(' ').slice(0, 260)
    for (const topic of selected) {
      const text = library.get(topic)
      if (!text || guidance.length + text.length + 1 > budget) continue
      guidance += '\n' + text
      sent.push(topic)
    }
    logger?.info(`assistant gameplay role=${job.role} revision=${revision()} skill=${path} ms=${(performance.now() - started).toFixed(2)} sections=${sent.join(',')} chars=${guidance.length}`)
    return guidance.trim()
  }
}

export function routeEstimate(points: { x: number; z: number; height: number }[]): string {
  if (points.length < 2) return ''
  const distance = (a: typeof points[number], b: typeof points[number]) => Math.hypot(a.x - b.x, a.z - b.z)
  const first = points[0], last = points[points.length - 1]
  const route = points.slice(1).reduce((sum, p, i) => sum + distance(points[i], p), 0)
  const direct = distance(first, last)
  const glide = Math.max(0, first.height - last.height) * 6
  return `Horizontal estimates between area centers at 10 m/s: ${Math.round(route)} m via areas (~${(route / 10).toFixed(1)} s), ` +
    `${Math.round(direct)} m direct (~${(direct / 10).toFixed(1)} s). ` +
    (glide ? `Default glide over net descent ~${Math.round(glide)} m. ` : '') +
    'These omit terrain, jumps, boosts and encounters. Preserve required milestones even on a shortcut.'
}

export function gameplayEvidence(moments: Moment[], result: unknown) {
  if (!object(result) || result.ok !== true || !object(result.avatarMotion)) return []
  const { scripts, actions } = result.avatarMotion
  const facts: string[] = []
  for (const moment of moments) {
    const { kind, owner, outcome } = moment
    const claim = (moment.requested ? 'requested ' : 'planned ') + kind + ' ' + JSON.stringify(outcome)
    if (owner && /^(?:src\/scripts\/)?[\w-]+\.tsx?$/.test(owner) && Array.isArray(scripts)) {
      const path = owner.startsWith('src/') ? owner : 'src/scripts/' + owner
      if (!scripts.includes(path)) {
        facts.push('Contradicted assignment for ' + claim + ': build snapshot missing ' + path + '. Check for reassignment.')
        continue
      }
    }
    if (object(actions) && actions.checked === true) {
      if (kind === 'weather' && Array.isArray(actions.weather)) {
        facts.push('Observed particle settings ' + JSON.stringify(actions.weather) + '. Visibility and movement unknown for ' + claim)
        continue
      }
      if (kind === 'route' && Array.isArray(actions.courses)) {
        facts.push('Observed course settings ' + JSON.stringify(actions.courses) + '. Shortcut behavior unknown for ' + claim)
        continue
      }
    }
    facts.push('Unknown in Play: ' + claim)
  }
  return facts
}
