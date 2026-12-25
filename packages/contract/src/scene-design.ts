export const SCENE_DESIGN_PATH = 'src/scripts/sceneDesign.ts'
const prefix = 'export const sceneDesign = '

function actionPaths(key: 'stroke' | 'control', plan?: Record<string, unknown>) {
  const entries: [string, unknown][] = []
  for (const rows of [plan?.avatarClips, plan?.avatarMotions]) {
    if (!Array.isArray(rows)) continue
    for (const row of rows) {
      if (typeof row?.action === 'string' && row[key]) entries.push([row.action, row[key]])
    }
  }
  return entries.length ? Object.fromEntries(entries) : undefined
}

export const actionStrokes = (plan?: Record<string, unknown>) => actionPaths('stroke', plan)
export const actionControls = (plan?: Record<string, unknown>) => actionPaths('control', plan)

export function encodeSceneDesign(plan: Record<string, unknown>) {
  const { course, settings } = plan
  return prefix + JSON.stringify({ course, settings, strokes: actionStrokes(plan), controls: actionControls(plan) }, null, 2) + '\n'
}

export function readSceneDesign(content: string): Record<string, unknown> {
  if (!content.startsWith(prefix)) throw Error('Expected a sceneDesign export in ' + SCENE_DESIGN_PATH)
  const value: unknown = JSON.parse(content.slice(prefix.length))
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid sceneDesign data.')
  return value as Record<string, unknown>
}
