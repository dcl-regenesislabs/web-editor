import { afterEach, expect, it, vi } from 'vitest'
import { DclButton, DclModal, DclProgressBar, dclModalSize } from '../../runtime-modules/dclKit'
import { HudBar, HudBoard, HudChip, HudObjective, HudStatus, HudTimer, hudChipHeight } from '../../runtime-modules/hudKit'
import { UiText, uiSizes } from '../../runtime-modules/uiComponents'
import { BODY_LINE, labelHeight } from '../../runtime-modules/pure/dclModalLayout'
import { ActionHint } from '../../runtime-modules/actionIcons'
import { mountStatusHud } from '../../runtime-modules/statusHud'
import { mountInteractHint } from '../../runtime-modules/interactHint'
import { createUiTheme, normalRecipe, recipeArt, type StyleArt } from '../../runtime-modules/pure/uiTheme'
import { lineRoom } from '../../runtime-modules/pure/textFit'
import { ResultsScreen } from '../../runtime-modules/gameScreens'
import { UiChoiceGrid, UiWindow, UiWindowActions, UiWindowText, uiChoiceGridHeight } from '../../runtime-modules/uiWindow'

const host = vi.hoisted(() => ({ items: [] as Array<() => unknown>, phone: true, art: undefined as StyleArt | undefined }))
vi.mock('@dcl/sdk/react-ecs', () => ({
  default: {
    createElement: (type: unknown, props: unknown, ...children: unknown[]) => ({ type, props, children }),
    useState: (value: unknown) => [value, () => {}]
  },
  UiEntity: (props: unknown) => ({ type: 'entity', props }),
  Label: (props: unknown) => ({ type: 'label', props })
}))
vi.mock('@dcl/sdk/ecs', () => ({ engine: { RootEntity: 0 }, UiCanvasInformation: { getOrNull: () => null } }))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => host.phone }))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => false }))
vi.mock('~runtime/uiTheme', () => ({ UI_CANVAS: { virtualWidth: 1920, virtualHeight: 1080 }, hasSceneUiTheme: () => false, sceneUiTheme: () => host.art === undefined ? createUiTheme() : { ...createUiTheme(), art: host.art }, sceneUiShape: () => ({ corner: 1, outline: 0, speed: 1, art: host.art }), bindUiTheme: () => {} }))
vi.mock('~runtime/hudLayout', () => ({ HUD_NOTICE_WIDTH: 440, HUD_GAP: 12, HUD_COLUMN_WIDTH: 340, markFixedWidthWindow: () => {}, addHudItem: (_slot: string, render: () => unknown) => { host.items.push(render); return () => {} } }))

afterEach(() => {
  host.phone = true
  host.art = undefined
  host.items.length = 0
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

// the engine measures only nodes with an elementId, and the phone check reports the rest as unchecked (U1)
it('names every text and button of a window, so the phone check measures them', () => {
  const window = UiWindow({ id: 'welcome', title: 'Welcome', onClose: () => {}, children: [
    UiWindowText({ text: 'Serve soup before the clock runs out.' }),
    UiChoiceGrid({ id: 'dish', choices: [{ label: 'Soup', detail: '2 tomatoes', onClick: () => {} }] }),
    UiWindowActions({ id: 'welcome', actions: [{ label: 'How to play', onClick: () => {} }, { label: 'Start', primary: true, onClick: () => {} }] })
  ] })
  expect(unnamed(window)).toEqual([])
  expect(ids(window)).toEqual([
    'welcome-title', 'welcome-close', 'window-text',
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
  const content = { label: 'Objective', value: 'Collect 5', detail: '0 / 5' }
  mountStatusHud('top', () => content)
  expect(hudChipHeight({ ...content, width: 300 })).toBeGreaterThanOrEqual(
    hudChipHeight() + labelHeight(1, uiSizes('hud').small, BODY_LINE)
  )
  expect(hudChipHeight({ label: 'Lap', value: '2' })).toBe(hudChipHeight())
  const card = checked(host.items[0]())
  expect(card.map(node => node.id)).toEqual(['status-hud-value-label', 'status-hud-value', 'status-hud-detail'])
  for (const node of card) {
    const font = node.id === 'status-hud-value' ? uiSizes('hud').text : uiSizes('hud').small
    expect(node.height).toBeGreaterThanOrEqual(labelHeight(1, font, BODY_LINE))
  }
})

it.each([true, false])('keeps the options inside a DclModal within their tiles (dense=%s)', dense => {
  host.phone = false
  const detail = 'Baila bajo la bola de espejos'
  const choices = [0, 1, 2].map(() => ({ label: 'Pista', detail, image: 'star.png', onClick() {} }))
  const grid = { columns: 3, dense }
  const props = { id: 'welcome', title: 'Disco', size: 'large' as const, contentHeight: uiChoiceGridHeight(3, grid) }
  // a wide window drawn before it must not lend it its width
  UiWindow({ id: 'wide', maxWidth: 1700 })
  const drawn = checked(DclModal({ ...props, children: UiChoiceGrid({ id: 'dance', choices, ...grid }) }))
  expect(drawn.length).toBeGreaterThan(0)
  const tile = dclModalSize(props).inner / 3
  const shown = checked(UiChoiceGrid({ id: 'dance', choices, ...grid })).find((node) => node.id === 'dance-choice-0-detail')?.text ?? ''
  expect(shown.replace('\n', ' ')).toBe(detail)
  expect(lineRoom(shown, uiSizes('window', { dense }).small)).toBeLessThanOrEqual(tile)
})

it('starts a title under a thick top border, unless a ribbon carries it over', () => {
  host.phone = false
  const size = (heading: string, image = '') => {
    host.art = recipeArt(normalRecipe({ shape: 'Fantasy', heading }))
    return dclModalSize({ id: 'end', title: 'The Last Berth', image }).sizes
  }
  expect(size('Rule').top).toBeGreaterThan(host.art?.rims.top ?? Infinity)
  expect(size('Ribbon').top).toBeUndefined()
  expect(size('Ribbon', 'win.png').top).toBeGreaterThan(size('Rule').pad)
})

it('keeps the label of a narrow chip whole, its value set smaller', () => {
  host.phone = false
  const theme = { ...createUiTheme(), art: recipeArt(normalRecipe({ shape: 'Fantasy' })) }
  for (const [label, value] of [['Flux port', 'Empty'], ['Regulator', '12:00']]) {
    const texts = checked(HudChip({ id: 'chip', label, value, width: 260, theme })).map((node) => node.text?.replace(/<\/?b>/g, ''))
    expect(texts).toContain(label)
    expect(texts).toContain(value)
  }
})

it('keeps a "<" in styled text, which a closing tag would swallow', () => {
  host.art = recipeArt(normalRecipe({ shape: 'Fantasy' }))
  const theme = { ...createUiTheme(), art: host.art }
  for (const piece of [DclButton({ id: 'previous', label: '<', width: 60, onPress: () => {} }), HudChip({ id: 'chip', value: 'I <3 you', theme })]) {
    const drawn = checked(piece).flatMap((node) => node.text ?? [])
    expect(drawn.some((text) => /^<b>(<|I <3 you)$/.test(text))).toBe(true)
  }
})

it('gives an empty board and its title two lines before cutting them', () => {
  host.phone = false
  const theme = { ...createUiTheme(), art: recipeArt(normalRecipe({ shape: 'Fantasy' })) }
  const board = (title: string, empty: string) => checked(HudBoard({ id: 'board', title, empty, rows: [], theme })).flatMap((node) => node.text ?? [])
  for (const text of board('Prop Hunt Champions of the Garden', 'No scores yet — be the first to find them all!')) expect(text).not.toContain('…')
})

it("draws a shield for a drawn style's messages, at the Window prefab's own size too, and frames the rest", () => {
  host.phone = false
  host.art = recipeArt(normalRecipe({ drawing: '0badc0de', window: 'Shield' }))
  const shielded = (over: object) => checked(DclModal({ id: 'hello', title: 'Royal Tournament', description: 'Win three duels.',
    actions: [{ label: 'Fight', onPress: () => {} }], ...over })).some((drawn) => drawn.image?.endsWith('-shield.png') === true)
  expect(shielded({})).toBe(true)
  expect(shielded({ size: 'medium' })).toBe(true)
  expect(shielded({ size: 'large' })).toBe(false)
  expect(shielded({ size: 'medium', contentHeight: 300 })).toBe(false)
})

it('draws the clock, the bar and the medals of a style that has them, and the kit\'s own of one that does not', () => {
  const drawn = (hud: boolean) => {
    host.art = recipeArt(normalRecipe({ shape: 'Cozy', panel: '#FFFBEF', button: '#5FA84E', rim: '#E0B465', text: '#6B3F17', titleFont: 'Fredoka', bodyFont: 'Fredoka', heading: 'None', drawing: '0badc0de', ...(hud ? { hud: true } : {}) }))
    const rows = [1, 2, 3].map((rank) => ({ rank, name: `P${rank}`, score: '10' }))
    return checked([HudTimer({ seconds: 9 }), HudChip({ coin: true, label: 'Gold', value: '20', id: 'gold' }), DclProgressBar({ id: 'xp', value: 3, max: 10, width: 300 }), HudBoard({ id: 'top', title: 'Best', rows })])
  }
  const pictures = (hud: boolean) => new Set(drawn(hud).flatMap((node) => /drawn-0badc0de-(\w+)\.png/.exec(node.image ?? '')?.[1] ?? []))
  const all = pictures(true)
  for (const piece of ['timer', 'coin', 'bar', 'fill', 'gold', 'silver', 'bronze', 'heading']) expect(all, piece).toContain(piece)
  for (const piece of ['timer', 'coin', 'bar', 'gold', 'heading']) expect(pictures(false), piece).not.toContain(piece)
  expect(drawn(true).map((node) => node.text?.replace('<b>', ''))).toEqual(expect.arrayContaining(['0:09', '3/10', 'Best', 'P3']))
})

it('draws a shaped style\'s counters, clock, bar and lines in its own silhouettes, with no chip behind them', () => {
  host.art = recipeArt(normalRecipe({ shape: 'Cozy', panel: '#FFFBEF', button: '#5FA84E', rim: '#E0B465', text: '#6B3F17', titleFont: 'Fredoka', bodyFont: 'Fredoka', heading: 'None', drawing: '0badc0de', hud: true, shapes: true }))
  const drawn = checked([HudTimer({ seconds: 9 }), HudChip({ coin: true, label: 'Gold', value: '20', id: 'gold' }), HudChip({ mark: 'goal', label: 'Pearls', value: '3/12', id: 'pearls' }), HudChip({ label: 'Lap', value: '2', id: 'lap' }),
    HudBar({ id: 'health', value: 40, max: 100, label: 'Health' }), HudObjective({ text: 'Round 2' }), HudStatus({ text: 'Two left' })])
  const pieces = new Set(drawn.flatMap((node) => /drawn-0badc0de-(\w+)\.png/.exec(node.image ?? '')?.[1] ?? []))
  expect([...pieces].sort()).toEqual(['clock', 'coin', 'fill', 'gauge', 'goal', 'life', 'ribbon'])
  expect(drawn.map((node) => node.text?.replace('<b>', ''))).toEqual(expect.arrayContaining(['0:09', '20', 'Gold', '3/12', '2', '40 / 100', 'Round 2', 'Two left']))
  expect(drawn.map((node) => node.id)).toEqual(expect.arrayContaining(['gold', 'gold-label', 'health-value', 'hud-objective', 'hud-status']))
})

const DRAWN = { titleFont: 'Luckiest Guy', bodyFont: 'Nunito', heading: 'ribbon', drawing: 'drawn-1a2b3c4d', hud: true, shapes: true }
interface Placed { width?: unknown; height?: unknown }
function boxes(node: unknown, out: Placed[] = []): Placed[] {
  if (Array.isArray(node)) { for (const child of node) boxes(child, out); return out }
  if (node === null || typeof node !== 'object') return out
  const { type, props, children } = node as { type?: unknown; props?: Record<string, unknown> | null; children?: unknown[] }
  if (typeof type === 'function') return boxes((type as (props: unknown) => unknown)({ ...props, ...(children !== undefined && children.length > 0 ? { children } : {}) }), out)
  if (props?.uiTransform !== undefined) out.push(props.uiTransform as Placed)
  boxes(props?.children, out)
  return boxes(children, out)
}

it.each(['Sign', 'Scroll', 'Shield', 'Frame'])('keeps a full results window on a phone, and no box the mobile client hides, in a drawn %s', (window) => {
  host.art = recipeArt(normalRecipe({ ...DRAWN, window }))
  const view = { id: 'results', title: 'Fábrica de Golosinas', kicker: 'Se acabó el tiempo', headline: '300 pts', note: 'Esperá a que pase la gomita y corré',
    stats: [{ label: 'Monedas', value: '+15' }, { label: 'Mejor', value: '300' }, { label: 'Caramelos', value: '3/8' }], actions: [{ label: 'Jugar de nuevo', onPress() {} }], onClose() {} }
  const drawn = boxes({ type: ResultsScreen, props: view })
  const panel = drawn.find((box) => (box as { elementId?: string }).elementId === 'results')
  expect(panel?.height).toBeLessThanOrEqual(640)
  expect(checked({ type: ResultsScreen, props: view }).some((node) => node.id === 'results-description' && !node.text?.includes('…'))).toBe(true)
  const play = boxes([{ type: HudBar, props: { id: 'hp', value: 40, max: 100, label: 'Vida' } }, { type: HudObjective, props: { id: 'goal', text: 'Faltan 5' } }])
  host.phone = false
  for (const box of [...drawn, ...play, ...boxes({ type: ResultsScreen, props: view })]) {
    expect(box.width).not.toBe(0)
    expect(box.height).not.toBe(0)
  }
})
