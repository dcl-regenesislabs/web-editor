import { object } from '@dcl-editor/contract'
import { checkedNodes, type Components } from './ui-measure'

export function aimAtButton(snapshot: Record<string, Components>, button: string) {
  const canvas = snapshot['0']?.UiCanvasInformation
  if (!object(canvas) || typeof canvas.width !== 'number' || typeof canvas.height !== 'number' ||
    !Number.isFinite(canvas.width) || !Number.isFinite(canvas.height) || canvas.width <= 0 || canvas.height <= 0)
    throw Error('No HUD canvas measurement. Check ui_layout before clicking.')

  const { nodes, parents } = checkedNodes(snapshot)
  const buttons = new Map(nodes.filter(n => n.pointer?.includes('pointer_events')).map(n => [n.entity, n]))
  const targets = new Set<number>()
  for (const node of nodes) {
    if (node.elementId !== button && node.text?.trim() !== button) continue
    // A measured label can sit several unnamed layout rows below its button.
    let id: number | undefined = node.entity
    const seen = new Set<number>()
    while (id && !seen.has(id)) {
      if (buttons.has(id)) {
        targets.add(id)
        break
      }
      seen.add(id)
      id = parents.get(id)
    }
  }
  const target = buttons.get([...targets][0])
  if (!target || targets.size !== 1)
    throw Error(`Found ${targets.size} visible buttons for "${button}". Use a unique elementId or label from ui_layout.`)
  const [left, top, width, height] = target.rect
  const x = left + width / 2, y = top + height / 2
  if (target.clipped || !target.rect.every(Number.isFinite) || width <= 0 || height <= 0 ||
    x < 0 || y < 0 || x >= canvas.width || y >= canvas.height)
    throw Error(`Button "${button}" is clipped, empty or outside the HUD. Check ui_layout.`)
  const cover = nodes.find(n => {
    if (!n.pointer?.length || (n.order ?? 0) <= (target.order ?? 0)) return false
    const [l, t, w, h] = n.rect
    return x >= l && x < l + w && y >= t && y < t + h
  })
  if (cover) throw Error(`Button "${button}" is covered by ${cover.elementId ?? 'another control'}. Check ui_layout.`)
  return { button, elementId: target.elementId, x: x / canvas.width, y: y / canvas.height }
}
