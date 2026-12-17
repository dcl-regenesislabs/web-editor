// The scene's screen UI nodes as the engine measured them. The engine writes UiLayoutFeedback
// (experimental) on every UI entity with an elementId, so the measurement is the scene's own CRDT:
// nodes without an elementId are counted, not measured.
import { object } from '@dcl-editor/contract'
import type { MeasuredNode, Rect } from './mobile-rules'

export type Components = Record<string, unknown>

function rect(value: unknown): number[] | null {
  if (!object(value)) return null
  const { x = 0, y = 0, width = 0, height = 0 } = value as Record<string, number | undefined>
  return [x, y, width, height]
}

// what makes a node take presses, as the engine counts it
function pointer(components: Components, transform: Record<string, unknown>): string[] {
  return [
    ...('PointerEvents' in components ? ['pointer_events'] : []),
    ...('UiInput' in components ? ['input'] : []),
    ...('UiDropdown' in components ? ['dropdown'] : []),
    ...(transform.pointerFilter === 1 || transform.pointerFilter === 'PFM_BLOCK' ? ['pointer_filter'] : [])
  ]
}

function node(entity: string, components: Components, feedback: Record<string, unknown>): Record<string, unknown> {
  const transform = object(components.UiTransform) ? components.UiTransform : {}
  const text = object(components.UiText) ? components.UiText : null
  const box = rect(feedback.rect)
  const shown = rect(feedback.visibleRect)
  const presses = pointer(components, transform)
  const kept: Record<string, unknown> = {
    entity: Number(entity),
    parent: transform.parent ?? 0,
    elementId: transform.elementId,
    order: feedback.drawOrder ?? 0,
    zIndex: transform.zIndex,
    rect: box,
    text: text?.value,
    fontSize: text?.fontSize
  }
  return {
    ...Object.fromEntries(Object.entries(kept).filter(([, value]) => value !== undefined && value !== null)),
    ...(shown !== null && JSON.stringify(shown) !== JSON.stringify(box) ? { clipped: true, visibleRect: shown } : {}),
    ...(presses.length > 0 ? { pointer: presses } : {})
  }
}

/** An unmeasured node the layout rules would have checked: it shows text or takes presses. */
export interface UnmeasuredNode { entity: number; elementId?: string; text?: string; pointer?: string[] }

/** The visible nodes the engine measured, in draw order; how many UI nodes it could not (no elementId), and which of
 * those show text or take presses, so a check that skipped them is not mistaken for a pass. */
export function measuredNodes(snapshot: Record<string, Components>): { nodes: Record<string, unknown>[]; unnamed: number; skipped: UnmeasuredNode[] } {
  const nodes: Record<string, unknown>[] = []
  const skipped: UnmeasuredNode[] = []
  let unnamed = 0
  for (const [entity, components] of Object.entries(snapshot)) {
    const transform = components.UiTransform
    if (!object(transform)) continue
    const feedback = components.UiLayoutFeedback
    if (!object(feedback)) {
      // named but never laid out by the engine is as unchecked as unnamed: only the count differs
      if (typeof transform.elementId !== 'string') unnamed++
      const text = object(components.UiText) && typeof components.UiText.value === 'string' && components.UiText.value.trim() !== '' ? components.UiText.value : undefined
      const presses = pointer(components, transform)
      if (text !== undefined || presses.length > 0) skipped.push({ entity: Number(entity), ...(typeof transform.elementId === 'string' ? { elementId: transform.elementId } : {}), ...(text !== undefined ? { text: text.slice(0, 60) } : {}), ...(presses.length > 0 ? { pointer: presses } : {}) })
      continue
    }
    if (feedback.visible === true) nodes.push(node(entity, components, feedback))
  }
  nodes.sort((a, b) => Number(a.order) - Number(b.order))
  return { nodes, unnamed, skipped }
}

/** The measured nodes as the layout rules read them, with every UI entity's parent, measured or not: the way from a
 * button up to its window passes through rows the engine did not measure. */
export function checkedNodes(snapshot: Record<string, Components>): { nodes: MeasuredNode[]; parents: Map<number, number>; unnamed: number; skipped: UnmeasuredNode[] } {
  const measured = measuredNodes(snapshot)
  const nodes = measured.nodes.flatMap((raw): MeasuredNode[] => {
    const rect = raw.rect
    if (!Array.isArray(rect) || rect.length !== 4 || !rect.every((n) => typeof n === 'number')) return []
    return [{
      entity: Number(raw.entity), parent: typeof raw.parent === 'number' ? raw.parent : undefined,
      elementId: typeof raw.elementId === 'string' ? raw.elementId : undefined,
      order: typeof raw.order === 'number' ? raw.order : undefined, rect: rect as Rect,
      text: typeof raw.text === 'string' ? raw.text : undefined,
      fontSize: typeof raw.fontSize === 'number' ? raw.fontSize : undefined,
      clipped: raw.clipped === true,
      visibleRect: Array.isArray(raw.visibleRect) && raw.visibleRect.length === 4 && raw.visibleRect.every(Number.isFinite)
        ? raw.visibleRect as Rect : undefined,
      pointer: Array.isArray(raw.pointer) ? raw.pointer.filter((p): p is string => typeof p === 'string') : undefined
    }]
  })
  const parents = new Map<number, number>()
  for (const [entity, components] of Object.entries(snapshot)) {
    const transform = components.UiTransform
    if (object(transform) && typeof transform.parent === 'number') parents.set(Number(entity), transform.parent)
  }
  return { nodes, parents, unnamed: measured.unnamed, skipped: measured.skipped }
}

export interface Unmeasurable {
  reason: 'no-ui' | 'no-element-ids' | 'explorer-has-no-layout-feedback'
  why: string
  instead: string
}

const BY_HAND = 'Check the layout rules by hand instead: the sizes and positions in the UI code against the scene-ui rules, and the turn\'s phone picture. Say which rules you checked only that way.'

/**
 * Why nothing on screen can be measured, or null when the engine measured at least one node:
 * an empty measurement must never read as "no problems".
 */
export function unmeasurable(snapshot: Record<string, Components>): Unmeasurable | null {
  let ui = 0
  let named = 0
  for (const components of Object.values(snapshot)) {
    if (!object(components.UiTransform)) continue
    if (object(components.UiLayoutFeedback)) return null
    ui++
    if (typeof components.UiTransform.elementId === 'string') named++
  }
  if (ui === 0) {
    return {
      reason: 'no-ui',
      why: 'The scene draws no screen UI right now: no entity has a UiTransform.',
      instead: 'Check that the scene sets its UI renderer (ReactEcsRenderer.setUiRenderer, or the HUD from ./runtime/hudLayout) and that the playtest reached the screen that shows it, then measure again.'
    }
  }
  if (named > 0) {
    return {
      reason: 'explorer-has-no-layout-feedback',
      why: `${named} of the ${ui} UI nodes have an elementId, but the explorer reported no layout for any of them (UiLayoutFeedback): this explorer build does not measure screen UI. Only the Bevy explorer does.`,
      instead: `Measuring again will not help. ${BY_HAND}`
    }
  }
  return {
    reason: 'no-element-ids',
    why: `None of the ${ui} UI nodes has an elementId: the engine measures only nodes with one.`,
    instead: `If uiTransform has elementId in this project's SDK (check its type, never guess), give every button, panel and text a unique one and measure again. If it does not: ${BY_HAND}`
  }
}
