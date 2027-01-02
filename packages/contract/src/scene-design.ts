export const SCENE_DESIGN_PATH = 'src/scripts/sceneDesign.ts'
const prefix = 'export const sceneDesign = '

function actionPaths(key: 'stroke' | 'control', plan?: Record<string, unknown>) {
  const entries: [string, unknown][] = []
  for (const rows of [plan?.avatarClips, plan?.avatarMotions]) {
    if (!Array.isArray(rows)) continue
    for (const row of rows) {
      if (key === 'stroke' && row?.loop) continue
      if (typeof row?.action === 'string' && row[key]) entries.push([row.action, row[key]])
    }
  }
  return entries.length ? Object.fromEntries(entries) : undefined
}

export function sharedDesign(plan?: Record<string, unknown>) {
  if (!plan) return
  const { course, settings, finishes } = plan
  const strokes = actionPaths('stroke', plan)
  const controls = actionPaths('control', plan)
  function byClip(field: 'reach' | 'fixedHands' | 'cycle') {
    const clips = Array.isArray(plan?.avatarClips) ? plan.avatarClips.filter(c => c?.[field] && typeof c.name === 'string') : []
    return clips.length ? Object.fromEntries(clips.map(c => [c.name, c[field]])) : undefined
  }
  const reaches = byClip('reach')
  const fixedHands = byClip('fixedHands')
  const cycles = byClip('cycle')
  if (course || settings || finishes || strokes || controls || reaches || fixedHands || cycles)
    return { course, settings, finishes, strokes, controls, reaches, fixedHands, cycles }
}

export function encodeSceneDesign(plan: Record<string, unknown>) {
  return prefix + JSON.stringify(sharedDesign(plan) ?? {}, null, 2) + '\n'
}

export function readSceneDesign(content: string): Record<string, unknown> {
  if (!content.startsWith(prefix)) throw Error('Expected a sceneDesign export in ' + SCENE_DESIGN_PATH)
  const value: unknown = JSON.parse(content.slice(prefix.length))
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid sceneDesign data.')
  return value as Record<string, unknown>
}
