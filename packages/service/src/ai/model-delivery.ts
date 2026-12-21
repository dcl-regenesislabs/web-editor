import type { ModelCopy } from '../../../contract/src/model-placement.ts'
import { object } from '../../../contract/src/assistant.ts'
import { modelPreviewLimit, type ModelPreview } from '../../../contract/src/editor-tools.ts'
import type { BrowserCall } from './types.ts'

// how many of the model's other targets show it, and why any does not: each reason once, as one runs to 200 characters
export function copiesOf(parsed: Record<string, unknown>, sent: ModelCopy[]): string {
  // an editor page from before `also` places into alone and answers none: the service is deployed ahead of the page
  const also = Array.isArray(parsed.also) ? parsed.also.filter(object) : sent.map((copy) => ({ into: copy.into,
    refused: `this editor does not place also targets: copy ${typeof parsed.model === 'string' ? parsed.model : 'the model'} onto them yourself, and again after each rebuild` }))
  const refused = new Map<string, string[]>()
  for (const copy of also) if (typeof copy.refused === 'string') refused.set(copy.refused, [...refused.get(copy.refused) ?? [], `"${String(copy.into)}"`])
  const placed = also.length - [...refused.values()].flat().length
  return (placed > 0 ? `; also on ${placed} target${placed === 1 ? '' : 's'}` : '') +
    [...refused].map(([reason, targets]) => `; not on ${targets.join(', ')}: ${reason}`).join('')
}

export function shortBuildDetail(value: unknown): string {
  return (value instanceof Error ? value.message : String(value)).slice(0, 2000)
}

function overShare(parsed: unknown, allocation?: number): string | null {
  const total = object(parsed) && object(parsed.stats) ? parsed.stats.triangles : undefined
  return allocation !== undefined && typeof total === 'number' && total > allocation
    ? `${total} triangles (this piece may use ${allocation})` : null
}

function clipMeasurements(parsed: Record<string, unknown>): Record<string, unknown>[] {
  return Array.isArray(parsed.clipDetails) ? parsed.clipDetails.filter(object) : []
}

function summary(parsed: unknown): string {
  if (!object(parsed)) return 'built'
  const stats = object(parsed.stats) ? parsed.stats : {}
  const warnings = Array.isArray(parsed.warnings) ? parsed.warnings.filter((w): w is string => typeof w === 'string') : []
  const clips = Array.isArray(parsed.clips) ? parsed.clips.filter((clip): clip is string => typeof clip === 'string') : undefined
  const clipDetails = clipMeasurements(parsed)
  const motion = clips?.map(name => {
    const clip = clipDetails.find(c => c.name === name)
    if (!clip) return name
    const metrics = [
      typeof clip.durationSeconds === 'number' && `${clip.durationSeconds} s`,
      typeof clip.tracks === 'number' && `${clip.tracks} track${clip.tracks === 1 ? '' : 's'}`,
      typeof clip.keyframes === 'number' && `${clip.keyframes} key${clip.keyframes === 1 ? '' : 's'}`
    ].filter(Boolean)
    return metrics.length ? `${name} (${metrics.join(', ')})` : name
  })
  return shortBuildDetail(`built (${String(stats.triangles ?? '?')} triangles, ${String(stats.materials ?? '?')} materials, ${String(parsed.kb ?? '?')} kb)` +
    (typeof parsed.model === 'string' ? `; model: ${parsed.model}` : '') +
    (typeof parsed.script === 'string' ? `; source: ${parsed.script}` : '') +
    (motion ? `; clips: ${motion.join(', ') || 'none'}` : '') +
    (warnings.length > 0 ? `; ${warnings.join('; ')}` : ''))
}

export function missingRequiredClips(parsed: unknown, requiredClips: string[], actionClip?: string): string[] {
  const clips = object(parsed) && Array.isArray(parsed.clips) ? parsed.clips : []
  const empty = object(parsed) ? clipMeasurements(parsed).filter(c => c.tracks === 0 || c.keyframes === 0 || (c.name === actionClip && c.changing === false)).map(c => c.name) : []
  return requiredClips.filter((clip) => !clips.includes(clip) || empty.includes(clip))
}

export async function deliverModel(parsed: unknown, into: string, triangles: number | undefined, call: BrowserCall, signal: AbortSignal) {
  let delivered = parsed
  let optimization = ''
  let previewMs = 0
  let confirmed = true
  let masterPreview: ModelPreview | undefined
  if (overShare(parsed, triangles) && object(parsed) && typeof parsed.id === 'string' && typeof parsed.model === 'string') {
    try {
      // the copies the build placed show the master too, and move with it
      const also = Array.isArray(parsed.also) ? parsed.also.filter(object).map((copy) => copy.id).filter((id): id is string => typeof id === 'string') : []
      const request = { type: 'optimizeModel', into: parsed.id, source: parsed.model, triangles, ...(also.length > 0 ? { also } : {}) }
      const candidate: unknown = JSON.parse(await call('scene_request', { request, label: `Optimizing ${into}`.slice(0, 80) }, signal, { writerOnly: true }))
      if (!object(candidate) || candidate.id !== parsed.id || candidate.sourceModel !== parsed.model || typeof candidate.model !== 'string' ||
          !object(candidate.stats) || typeof candidate.stats.triangles !== 'number' || typeof candidate.optimizeMs !== 'number') throw new Error('incomplete optimization receipt')
      optimization = `; master ${parsed.model} (${object(parsed.stats) ? parsed.stats.triangles : '?'} triangles, ${parsed.kb ?? '?'} kb); mesh optimization ${candidate.optimizeMs} ms`
      if (typeof candidate.previewMs === 'number') previewMs += candidate.previewMs
      if (candidate.model !== parsed.model) {
        if (modelPreviewLimit()(parsed.preview)) masterPreview = parsed.preview
        delivered = { ...candidate, script: parsed.script }
        if (Array.isArray(parsed.warnings) && parsed.warnings.length) optimization += `; master warnings: ${shortBuildDetail(parsed.warnings.filter(w => typeof w === 'string').join('; '))}`
      } else if (typeof candidate.reason === 'string') optimization += `; ${candidate.reason}`
    } catch (error) {
      if (signal.aborted) throw error
      confirmed = false
      optimization = `; optimization unconfirmed (${shortBuildDetail(error)}); inspect the current target before further edits`
    }
  }
  const over = overShare(delivered, triangles)
  const current = confirmed ? delivered : { id: object(parsed) ? parsed.id : into }
  const detail = (confirmed ? '' : 'last confirmed export: ') + summary(delivered) + optimization +
    (over === null ? '' : `; OVER its share: ${over}`)
  return { current, detail, masterPreview, previewMs }
}
