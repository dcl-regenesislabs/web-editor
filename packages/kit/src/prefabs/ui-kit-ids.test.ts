import { expect, it, vi } from 'vitest'
import { ActionHint } from '../../runtime-modules/actionIcons'
import { mountInteractHint } from '../../runtime-modules/interactHint'
import { createUiTheme } from '../../runtime-modules/pure/uiTheme'
import { UiChoiceGrid, UiWindow, UiWindowActions, UiWindowText } from '../../runtime-modules/uiWindow'

const host = vi.hoisted(() => ({ items: [] as Array<() => unknown> }))
vi.mock('@dcl/sdk/react-ecs', () => ({
  default: {
    createElement: (type: unknown, props: unknown, ...children: unknown[]) => ({ type, props, children }),
    useState: (value: unknown) => [value, () => {}]
  },
  UiEntity: (props: unknown) => ({ type: 'entity', props }),
  Label: (props: unknown) => ({ type: 'label', props })
}))
vi.mock('@dcl/sdk/ecs', () => ({}))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => true }))
vi.mock('~runtime/uiTheme', () => ({ sceneUiTheme: () => createUiTheme(), bindUiTheme: () => {} }))
vi.mock('~runtime/hudLayout', () => ({ HUD_NOTICE_WIDTH: 440, addHudItem: (_slot: string, render: () => unknown) => { host.items.push(render); return () => {} } }))

interface Drawn { id?: string; text?: string; pressable: boolean }

// every node the tree draws that shows text or takes presses, function components rendered in place
function checked(node: unknown, out: Drawn[] = []): Drawn[] {
  if (node === null || typeof node !== 'object') return out
  if (Array.isArray(node)) {
    for (const child of node) checked(child, out)
    return out
  }
  const element = node as { type?: unknown; props?: Record<string, unknown> | null; children?: unknown[] }
  if (typeof element.type === 'function') {
    const children = element.children !== undefined && element.children.length > 0 ? { children: element.children } : {}
    return checked((element.type as (props: unknown) => unknown)({ ...element.props, ...children }), out)
  }
  const props = element.props ?? {}
  const id = (props.uiTransform as { elementId?: unknown } | undefined)?.elementId
  const text = typeof props.value === 'string' && props.value !== '' ? props.value : undefined
  const pressable = typeof props.onMouseDown === 'function'
  if (text !== undefined || pressable) out.push({ ...(typeof id === 'string' ? { id } : {}), ...(text === undefined ? {} : { text }), pressable })
  checked(props.children, out)
  checked(element.children, out)
  return out
}
const unnamed = (node: unknown) => checked(node).filter((drawn) => drawn.id === undefined)
const ids = (node: unknown) => checked(node).map((drawn) => drawn.id)

// the engine measures only nodes with an elementId, and the phone check reports the rest as unchecked (U1)
it('names every text and button of a window, so the phone check measures them', () => {
  const window = UiWindow({ id: 'welcome', title: 'Welcome', onClose: () => {}, children: [
    UiWindowText({ text: 'Serve soup before the clock runs out.' }),
    UiChoiceGrid({ id: 'dish', choices: [{ label: 'Soup', detail: '2 tomatoes', onClick: () => {} }] }),
    UiWindowActions({ id: 'welcome', actions: [{ label: 'How to play', onClick: () => {} }, { label: 'Start', primary: true, onClick: () => {} }] })
  ] })
  expect(unnamed(window)).toEqual([])
  expect(ids(window)).toEqual([
    'welcome-title', 'welcome-close', 'welcome-close-label', 'window-text',
    'dish-choice-0', 'dish-choice-0-label', 'dish-choice-0-detail',
    'welcome-action-0', 'welcome-action-0-label', 'welcome-action-1', 'welcome-action-1-label'
  ])
})

it('names the text of the interaction hint and of an action hint', () => {
  mountInteractHint(() => 'New order: Salad')
  expect(ids(host.items[0]())).toEqual(['interact-hint-text'])
  expect(ids(ActionHint({ icon: 'chop', label: 'Hold to chop', theme: createUiTheme() }))).toEqual(['hint-chop'])
  expect(ids(ActionHint({ icon: 'chop', label: 'Hold to chop', id: 'how-chop', theme: createUiTheme() }))).toEqual(['how-chop'])
})
