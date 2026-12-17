import { Type } from '@earendil-works/pi-ai'
import { object } from '../../../contract/src/assistant.ts'
import type { SkillsComponent } from '../adapters/skills.ts'
import { openingSchema, validOpening, type Opening } from './opening.ts'

const topics = ['route', 'encounter', 'weather', 'work', 'puzzle', 'discovery', 'social', 'motion', 'signals'] as const
type Topic = typeof topics[number]
const isTopic = (name: unknown): name is Topic => topics.some(topic => topic === name)

export const momentsSchema = Type.Array(Type.Object({
  kind: Type.Union(topics.map(name => Type.Literal(name))),
  outcome: Type.String({ minLength: 3, maxLength: 140, description: 'Trigger and perceptible result.' }),
  requested: Type.Boolean({ description: 'True for an explicit creator request. False for a design choice.' }),
  opening: Type.Optional(openingSchema),
  race: Type.Optional(Type.Union([Type.Boolean(), Type.Literal('trial')], { description: 'On the route moment use true for races with a shared start or "trial" for independent starts and time trials. List start first and finish last. For a choice, fan two paths out toward distinct checkpoint areas before rejoining. Specify a different earned effect at each in introduces and modules. The terrain can mark the exits automatically. Omit for free exploration or survival in place.' })),
  reveal: Type.Optional(Type.Union([Type.Literal('rise'), Type.Literal('lift'), Type.Literal('spin')], {
    description: 'On a discovery or motion, show earned progress in the world. With split:true set target to one dedicated model into with collisions:"none", no copies, prefab, set or clips. Entry animates it on server setReveal. Use rise to appear, lift to raise a panel 4 m or spin to power a rotor about local Y. Separate supports. Describe what becomes playable and enforce access separately.'
  })),
  sweep: Type.Optional(Type.Boolean({ description: 'For a traveling front like a wave, avalanche or moving wall. Set target to its placed model, full width along local X and base at y=0. Use shared sweepAt for art, hits and HUD. For other moving hazards order the damaging part as a separate root model. GLB children cannot be found by ECS name.' })),
  trap: Type.Optional(Type.Union([Type.Literal('swing'), Type.Literal('jet')], {
    description: 'Timed encounter. For a jet barrier use rowAt. Otherwise target only the moving model, separate from supports. Specify name, scene pivot xyz, radius, swing length or jet height in metres in both model brief and module contract. Use trapAt and no motion clip.'
  })),
  rowAt: Type.Optional(Type.String({ minLength: 1, maxLength: 100,
    description: 'Prefer for timed fire or steam across a dry race trail. With trap:"jet", name one intermediate checkpoint area with one path in and one out. The terrain makes a row of vents. Use split:true, omit target and order no plume models. Set the gate on approach, then cross the row to earn the exit.'
  })),
  particles: Type.Optional(Type.Union([Type.Literal('rain'), Type.Literal('snow')], {
    description: 'On fresh flat or journey terrain the editor places one continuous player-following Ambient Particles effect. Scripts handle the consequences. Omit for custom, intermittent or localized precipitation.'
  })),
  storm: Type.Optional(Type.Boolean({ description: 'With particles, add drifting mist, density and crosswind for a storm or blizzard.' })),
  owner: Type.Optional(Type.String({ minLength: 1, maxLength: 100, description: 'Responsible script filename.' })),
  target: Type.Optional(Type.String({ minLength: 1, maxLength: 100, description: 'Exact planned model name if needed.' }))
}, { additionalProperties: false }), {
  minItems: 1, maxItems: 8, description: 'Cover each requested mechanic and effect. Use social for cooperation or competition. Naming an owner only routes advice. Start new scripts via modules in this plan.'
})

export interface Moment { kind: Topic; outcome: string; owner?: string; target?: string; requested?: boolean; particles?: 'rain' | 'snow'; storm?: boolean; opening?: Opening; race?: boolean | 'trial'; sweep?: boolean; trap?: 'swing' | 'jet'; rowAt?: string; reveal?: 'rise' | 'lift' | 'spin' }

export function hasRace(moments?: Moment[]) {
  return moments?.some(m => m.kind === 'route' && (m.race === true || m.race === 'trial')) ?? false
}

export function readMoments(value: unknown): Moment[] {
  if (!Array.isArray(value)) return []
  return value.filter((row): row is Moment => object(row) && isTopic(row.kind) && typeof row.outcome === 'string' && row.outcome.trim().length >= 3 &&
    row.outcome.length <= 140 && (row.owner === undefined || typeof row.owner === 'string' && row.owner.length <= 100) &&
    (row.target === undefined || typeof row.target === 'string' && row.target.length <= 100) &&
    (row.particles === undefined || row.particles === 'rain' || row.particles === 'snow') &&
    (row.requested === undefined || typeof row.requested === 'boolean')).slice(0, 8).map(row => {
      const copy = { ...row }
      if (!copy.target?.trim() || copy.sweep || (copy.kind !== 'motion' && copy.kind !== 'discovery') ||
        (copy.reveal !== 'rise' && copy.reveal !== 'lift' && copy.reveal !== 'spin')) delete copy.reveal
      if (copy.opening !== undefined && !validOpening(copy.opening)) delete copy.opening
      if (copy.kind !== 'encounter' || copy.sweep === true || (copy.trap !== 'swing' && copy.trap !== 'jet')) delete copy.trap
      if (copy.trap !== 'jet' || copy.target || typeof copy.rowAt !== 'string' ||
        !copy.rowAt.trim() || copy.rowAt.length > 100) delete copy.rowAt
      return copy
    })
}

export function assignMoments(plan: Record<string, unknown>): Moment[] {
  const models = Array.isArray(plan.models) ? plan.models.filter(object) : []
  const jobs = object(plan.modules) && Array.isArray(plan.modules.files) ? plan.modules.files.filter(object) : []
  const script = (name: string) => name.replace(/^src\/scripts\//, '').replace(/\.tsx?$/, '')
  const moments = readMoments(plan.moments)
  const key = (name: unknown) => typeof name === 'string' ? name.trim().toLowerCase() : ''
  const movers = moments.filter(m => m.trap || m.sweep || m.reveal)
  for (const moment of moments) {
    if (!moment.reveal) continue
    const matches = (name: unknown) => key(name) === key(moment.target)
    const roots = models.filter(m => matches(m.into))
    const root = roots[0]
    if (!jobs.some(j => j.split === true) || roots.length !== 1 || root.into !== moment.target ||
        root.collisions !== 'none' || root.placePrefab || root.setSize || root.autoplay ||
        Array.isArray(root.requiredClips) && root.requiredClips.length || Array.isArray(root.also) && root.also.length ||
        models.some(m => object(m.placePrefab) && matches(m.placePrefab.name) ||
          Array.isArray(m.also) && m.also.some(c => object(c) && (matches(c.into) || matches(c.rootName)))) ||
        movers.some(m => m !== moment && matches(m.target))) delete moment.reveal
  }
  return moments.map(moment => {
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
  | { role: 'script'; name: string; runtime?: string[]; side?: 'Server' | 'Client' | 'Whole' }
export type Guidance = (job: Job, moments?: Moment[], route?: boolean) => string

const byModule: Record<string, Topic | 'timing'> = {
  'pure/taskDeadline.ts': 'timing',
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
    const selected = new Set<Topic | 'display' | 'timing'>()
    if (job.role === 'script' && (job.side === 'Client' || job.side === 'Server')) selected.add('social')
    if (job.role === 'script' && job.name.endsWith('.tsx')) selected.add('signals')
    const cues: string[] = []
    for (const moment of moments) {
      if (art) {
        if (moment.target === job.name) {
          if (moment.reveal) {
            const pivot = moment.reveal === 'spin' ? 'Center its vertical spin axis on local Y. Use asymmetric details to show rotation.' :
              moment.reveal === 'lift' ? 'Model the closed panel only. It lifts 4 m.' : 'Author the full reward at its final position. It rises into view.'
            cues.push(pivot + ' No supports, collider or animation clip.')
          }
          else if (moment.sweep === true) cues.push('Moving wall. Model its full width along X, base at y=0, centered on Z. The script moves the root along +Z.')
          else if (moment.trap === 'swing') cues.push('Only the hanging arm and weight. Pivot at local origin, weight centered at (0,-length,0). Match the specified radius. No supports, collider or animation clip.')
          else if (moment.trap === 'jet') cues.push('Only the plume at full height and radius, base at local origin, rising along +Y. No vent, collider or animation clip.')
          else if (moment.kind === 'encounter') cues.push('For a timed hazard the damaging part needs its own movable root with a known pivot. Keep clip motion cosmetic.')
          cues.push(moment.outcome)
        }
      } else {
        if (job.role === 'script' && moment.owner && moment.owner !== job.name && 'src/scripts/' + moment.owner !== job.name) continue
        selected.add(moment.kind)
      }
    }
    if (art && (job.animated || cues.length)) selected.add('motion')
    if (job.role === 'script') {
      for (const name of job.runtime ?? []) if (Object.hasOwn(byModule, name)) selected.add(byModule[name])
      if (selected.has('work') && (job.side === 'Whole' || job.runtime?.includes('game.ts'))) selected.add('social')
      if (job.side !== 'Server' && selected.has('work')) selected.add('display')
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
    const budget = art ? 640 : 1050
    const cue = cues.join(' ').slice(0, 260)
    const excerpts = [...selected].map(topic => {
      const text = library?.get(topic)
      if (!text) throw Error('Missing gameplay technique: ' + topic)
      const end = text.indexOf('. ')
      return { topic, text, lead: end < 0 ? text : text.slice(0, end + 1) }
    })
    // Reserve the first sentence of every technique before spending space on the details.
    let room = budget - cue.length - excerpts.reduce((size, entry) => size + entry.lead.length + 1, 0)
    const compact: string[] = []
    const lines = excerpts.map(({ topic, text, lead }) => {
      if (text.length - lead.length > room) {
        compact.push(topic)
        return lead
      }
      room -= text.length - lead.length
      return text
    })
    const guidance = [cue, ...lines].filter(Boolean).join('\n').slice(0, budget)
    logger?.info(`assistant gameplay role=${job.role} revision=${revision()} skill=${path} ms=${(performance.now() - started).toFixed(2)} sections=${[...selected].join(',')} chars=${guidance.length} compact=${compact.join(',') || 'none'}`)
    return guidance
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
  const { scripts, actions, hudWarnings, scriptWarnings = result.avatarMotion.eligibilityWarnings } = result.avatarMotion
  const facts = [scriptWarnings, hudWarnings].flatMap(list =>
    Array.isArray(list) ? list.filter((s): s is string => typeof s === 'string').slice(0, 5) : [])
  if (result.avatarMotion.publishedHolding === true && moments.some(m => m.kind === 'work'))
    facts.push('Trace solo recovery in the code with every slot full and another input in hand. If output spoils, can the player put down the input, clear the station and resume without restarting? Fix circular instructions and check the visible hint.')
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
    if (moment.reveal) {
      facts.push('Verify ' + moment.target + ' before and after earned progress for ' + claim + '. Check access separately. A moving visual cannot enforce progress.')
      continue
    }
    if (object(actions) && actions.checked === true) {
      if (kind === 'weather') {
        const effect = moment.particles
        const weather = Array.isArray(actions.weather) ? actions.weather.filter(object) : []
        const matches = weather.filter(row => !effect || row.effect === effect)
        if (effect && !matches.length) {
          facts.push('Unknown in Play: ' + claim + '. Build found no ' + effect + ' emitter. Check for custom visuals. Sound alone cannot show weather.')
          continue
        }
        if (matches.length) {
          const ready = matches.find(row => row.enabled === true && row.texture === true)
          const unavailable = effect && matches.every(row => row.enabled === false || row.texture === false)
          const detail = unavailable ? 'Contradicted ' + effect + ' setup. Matching emitters are disabled or missing textures' :
            'Observed particle settings ' + JSON.stringify(ready ?? matches[0])
          facts.push(detail + '. Visibility and movement unknown for ' + claim)
          continue
        }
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
