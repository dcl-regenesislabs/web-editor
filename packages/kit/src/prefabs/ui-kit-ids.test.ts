import { afterEach, expect, it, vi } from 'vitest'
import { dclModalSize } from '../../runtime-modules/dclKit'
import { UiText, uiSizes } from '../../runtime-modules/uiComponents'
import { BODY_LINE, labelHeight } from '../../runtime-modules/pure/dclModalLayout'
import { ActionHint } from '../../runtime-modules/actionIcons'
import { mountStatusHud } from '../../runtime-modules/statusHud'
import { mountCompactHud } from '../../runtime-modules/hudKit'
import { mountInteractHint } from '../../runtime-modules/interactHint'
import { createUiTheme } from '../../runtime-modules/pure/uiTheme'
import { UiChoiceGrid, UiWindow, UiWindowActions, UiWindowText, uiChoiceGridHeight } from '../../runtime-modules/uiWindow'

const host = vi.hoisted(() => ({ items: [] as Array<() => unknown>, phone: true, systems: new Set<() => void>() }))
vi.mock('@dcl/sdk/react-ecs', () => ({
  default: {
    createElement: (type: unknown, props: unknown, ...children: unknown[]) => ({ type, props, children }),
    useState: (value: unknown) => [value, () => {}]
  },
  UiEntity: (props: unknown) => ({ type: 'entity', props }),
  Label: (props: unknown) => ({ type: 'label', props })
}))
vi.mock('@dcl/sdk/ecs', () => ({ engine: {
  addSystem: (tick: () => void) => host.systems.add(tick),
  removeSystem: (tick: () => void) => host.systems.delete(tick)
} }))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => host.phone }))
vi.mock('~runtime/uiTheme', () => ({ sceneUiTheme: () => createUiTheme(), bindUiTheme: () => {} }))
vi.mock('~runtime/hudLayout', () => ({
  HUD_NOTICE_WIDTH: 440, HUD_COLUMN_WIDTH: 340,
  addHudItem: (_slot: string, render: () => unknown) => {
    host.items.push(render)
    return () => { host.items = host.items.filter(item => item !== render) }
  }
}))

afterEach(() => {
  host.phone = true
  host.items.length = 0
  host.systems.clear()
})

interface Drawn { id?: string; text?: string; image?: string; height?: number; pressable: boolean }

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
  const transform = props.uiTransform as { elementId?: string; height?: number } | undefined
  const image = (props.uiBackground as { texture?: { src?: string } } | undefined)?.texture?.src
  const text = typeof props.value === 'string' && props.value !== '' ? props.value : undefined
  const pressable = typeof props.onMouseDown === 'function'
  if (text !== undefined || image !== undefined || pressable) out.push({ id: transform?.elementId, text, image, height: transform?.height, pressable })
  checked(props.children, out)
  checked(element.children, out)
  return out
}
const unnamed = (node: unknown) => checked(node).filter((drawn) => drawn.id === undefined && drawn.image === undefined)
const ids = (node: unknown) => checked(node).filter((drawn) => drawn.image === undefined).map((drawn) => drawn.id)

it.each([true, false])('keeps pending goals visible and marks a pickup independently of colour (phone %s)', phone => {
  host.phone = phone
  const goals = ['Leaf', 'Sun', 'Star'].map(label => ({ label, icon: label + '.png', done: false }))
  const remove = mountCompactHud(() => ({ goals }))
  const draw = () => checked(host.items.map(render => render()))
  expect(draw().flatMap(d => d.text ?? [])).toEqual(['Leaf', 'Sun', 'Star'])
  expect(draw().filter(d => d.image)).toHaveLength(3)
  goals[1].done = true
  host.systems.forEach(tick => tick())
  expect(draw().flatMap(d => d.image ?? [])).toEqual(['Leaf.png', 'Sun.png', 'assets/images/action-icons/check.png', 'Star.png'])
  expect(draw().every(d => !d.pressable && (d.id || d.image))).toBe(true)
  goals.push({ label: 'Water', icon: 'water.png', done: false })
  expect(draw()).toMatchObject([{ id: 'hud-goals', text: '1/4' }])
  goals.length = 0
  expect(draw()).toEqual([])
  remove()
  expect(host.items).toHaveLength(0)
})

it.each([true, false])('measures a compact action and removes it between rounds (phone %s)', phone => {
  host.phone = phone
  let label = 'Start'
  const remove = mountCompactHud(() => ({ action: label ? { label, onClick: vi.fn() } : null }))
  const draw = () => checked(host.items.map(render => render()))
  expect(draw()).toMatchObject([
    { id: 'hud-action', height: phone ? 80 : 48, pressable: true },
    { id: 'hud-action-label', text: 'Start', pressable: false }
  ])
  label = ''
  host.systems.forEach(tick => tick())
  expect(draw()).toEqual([])
  label = 'Replay'
  host.systems.forEach(tick => tick())
  expect(draw()[1].text).toBe('Replay')
  remove()
  expect(draw()).toEqual([])
  expect(host.systems.size).toBe(0)
})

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

it.each([false, true])('fits a four-item illustrated shop in its window on both canvases (phone=%s)', phone => {
  host.phone = phone
  const choices = ['Apple', 'Pear', 'Melon', 'Peach'].map(label => ({ label, detail: '10 coins', image: label + '.png', onClick() {} }))
  const grid = UiChoiceGrid({ id: 'shop', choices, dense: true })
  const size = uiSizes('window', { dense: true })
  const label = labelHeight(1, size.text, BODY_LINE)
  const detail = labelHeight(1, size.small, BODY_LINE)
  const rows = Math.ceil(choices.length / (phone ? 2 : 3))
  const height = grid.props.uiTransform.height
  expect(height).toBeGreaterThanOrEqual(rows * (label + detail + 2 * size.pad + size.gap))
  expect(uiChoiceGridHeight(choices.length, { dense: true })).toBe(height)
  const drawn = checked(grid)
  for (const [i, choice] of choices.entries()) {
    const id = `shop-choice-${i}`
    expect(drawn.find(node => node.id === id + '-icon')?.image).toBe(choice.image)
    expect(drawn.find(node => node.id === id + '-label')?.height).toBeGreaterThanOrEqual(label)
    expect(drawn.find(node => node.id === id + '-detail')?.height).toBeGreaterThanOrEqual(detail)
  }
  const modal = dclModalSize({ id: 'shop', title: 'Shop', size: 'large', contentHeight: height, onClose() {} })
  expect(modal.content).toBe(height)
  expect(modal.height).toBeLessThanOrEqual(modal.sizes.maxHeight)
  const panel = UiWindow({ id: 'shop', title: 'Shop', contentHeight: height, children: grid })
  if (phone) expect(panel.props.uiTransform.height).toBe('100%')
  else expect(panel.props.uiTransform.height).toBeGreaterThan(height)
  expect(UiWindowText({ text: 'Choose', muted: true, dense: true }).props.height).toBeGreaterThanOrEqual(detail)
})

it('gives a default text and every line of the status HUD a whole line of height', () => {
  expect(UiText({ value: 'Round', size: 20, color: createUiTheme().text }).props.uiTransform.height).toBeGreaterThanOrEqual(labelHeight(1, 20, BODY_LINE))
  mountStatusHud('top', () => ({ label: 'Objective', value: 'Collect 5', detail: '0 / 5' }))
  const card = checked(host.items[0]())
  expect(card.map(node => node.id)).toEqual(['status-hud-label', 'status-hud-value', 'status-hud-detail'])
  for (const node of card) {
    const font = node.id === 'status-hud-value' ? uiSizes('hud').text : uiSizes('hud').small
    expect(node.height).toBeGreaterThanOrEqual(labelHeight(1, font, BODY_LINE))
  }
})
