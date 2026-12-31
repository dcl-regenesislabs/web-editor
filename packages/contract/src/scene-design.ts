export const SCENE_DESIGN_PATH = 'src/scripts/sceneDesign.ts'
const prefix = 'export const sceneDesign = '

function actionPaths(key: 'stroke' | 'control', plan?: Record<string, unknown>) {
  const entries: [string, unknown][] = []
  for (const rows of [plan?.avatarClips, plan?.avatarMotions]) {
    if (!Array.isArray(rows)) continue
    for (const row of rows) {
      if (row?.move || (key === 'stroke' && row?.loop)) continue
      if (typeof row?.action === 'string' && row[key]) entries.push([row.action, row[key]])
    }
  }
  return entries.length ? Object.fromEntries(entries) : undefined
}

// Everything createHeldTool needs, so scripts never supply a grip, a pose or a clip path.
function heldTools(plan: Record<string, unknown>) {
  const clips = Array.isArray(plan.avatarClips) ? plan.avatarClips.filter(c => c?.move && c.guard && c.tool) : []
  if (!clips.length) return
  return Object.fromEntries([...new Set(clips.map(c => c.tool as string))].map(tool => {
    const own = clips.filter(c => c.tool === tool)
    return [tool, { ...own[0].held, guard: own[0].guard, swings: own.filter(c => c.stroke)
      .map(c => ({ name: c.move, src: c.path, stroke: c.stroke, ...c.handle })) }]
  }))
}

export function sharedDesign(plan?: Record<string, unknown>) {
  if (!plan) return
  const { course, settings } = plan
  const strokes = actionPaths('stroke', plan)
  const controls = actionPaths('control', plan)
  function byClip(field: 'reach' | 'fixedHands' | 'cycle') {
    const clips = Array.isArray(plan?.avatarClips) ? plan.avatarClips.filter(c => c?.[field] && typeof c.name === 'string') : []
    return clips.length ? Object.fromEntries(clips.map(c => [c.name, c[field]])) : undefined
  }
  const reaches = byClip('reach')
  const fixedHands = byClip('fixedHands')
  const cycles = byClip('cycle')
  const tools = heldTools(plan)
  if (course || settings || strokes || controls || reaches || fixedHands || cycles || tools)
    return { course, settings, strokes, controls, reaches, fixedHands, cycles, heldTools: tools }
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
