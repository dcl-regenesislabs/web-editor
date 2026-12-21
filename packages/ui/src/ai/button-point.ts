import { object } from '@dcl-editor/contract'
import { checkedNodes, type Components } from './ui-measure'

/** Use the current layout at dispatch time. The label can be inside an unmeasured row. */
export function buttonPoint(snapshot: Record<string, Components>, label: string): { x: number; y: number } {
  const canvas = snapshot['0']?.UiCanvasInformation
  if (!object(canvas) || typeof canvas.width !== 'number' || typeof canvas.height !== 'number' ||
    !Number.isFinite(canvas.width) || !Number.isFinite(canvas.height) || canvas.width <= 0 || canvas.height <= 0)
    throw new Error('No measured UI canvas. Use view and click with x/y.')
  const { nodes, parents } = checkedNodes(snapshot)
  const byEntity = new Map(nodes.map(node => [node.entity, node]))
  const matches = new Set<number>()
  const wanted = label.trim().toLowerCase()
  for (const node of nodes) {
    if (!wanted || node.text?.trim().toLowerCase() !== wanted || node.clipped) continue
    const seen = new Set<number>()
    let id: number | undefined = node.entity
    while (id !== undefined && !seen.has(id)) {
      seen.add(id)
      const ancestor = byEntity.get(id)
      if (ancestor?.pointer?.includes('pointer_events')) {
        matches.add(id)
        break
      }
      id = parents.get(id)
    }
  }
  if (!matches.size) throw new Error('No measured button with that visible text. Fix missing uiTransform.elementId on both label and press target before retrying by text, or use view and click with x/y.')
  if (matches.size !== 1) throw new Error('Several buttons match that text. Use view and click with x/y.')
  const button = byEntity.get([...matches][0])!
  const [left, top, width, height] = button.rect
  if (button.clipped || !button.rect.every(Number.isFinite) || width <= 0 || height <= 0 ||
    left < 0 || top < 0 || left + width > canvas.width || top + height > canvas.height)
    throw new Error('That button is not fully visible. Check the current layout.')
  const x = left + width / 2
  const y = top + height / 2
  for (const node of nodes) {
    if (!node.pointer?.length || (node.order ?? 0) <= (button.order ?? 0)) continue
    const [l, t, w, h] = node.rect
    if (x >= l && x < l + w && y >= t && y < t + h)
      throw new Error('Another control covers the button. Check the current layout.')
  }
  return { x: x / canvas.width, y: y / canvas.height }
}
