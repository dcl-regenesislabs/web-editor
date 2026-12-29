import { beforeEach, expect, it, vi } from 'vitest'
import type { PBInputModifier } from '@dcl/sdk/ecs'
import { createUiTheme, styleArt } from '../../runtime-modules/pure/uiTheme'
import { LeaderboardScreen, ResultsScreen, RewardScreen, DialogScreen, closeCountdown, closeDialog, mountResults, showCountdown, showDialog } from '../../runtime-modules/gameScreens'
import { HudBoard, HudObjective, hudLineHeight } from '../../runtime-modules/hudKit'
import { mountStatusHud } from '../../runtime-modules/statusHud'
import { countdownStep, dialogLine, boardRows, resultsContentHeight, GAME_SCREEN_SIZES, COUNTDOWN_GO_SECONDS } from '../../runtime-modules/pure/gameScreens'

const host = vi.hoisted(() => ({
  modifier: null as PBInputModifier | null,
  mobile: false,
  fantasy: false,
  systems: [] as Array<(dt: number) => void>,
  items: [] as Array<{ slot: string; render: () => unknown; open?: () => boolean }>
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => false }))
vi.mock('@dcl/sdk/ecs', () => ({ UiCanvasInformation: { getOrNull: () => null },
  InputModifier: {
    getOrNull: () => host.modifier,
    createOrReplace: (_player: number, value: PBInputModifier) => { host.modifier = value },
    deleteFrom: () => { host.modifier = null }
  },
  engine: { RootEntity: 0, addSystem: (fn: (dt: number) => void) => { host.systems.push(fn) }, removeSystem: () => {} } }))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => host.mobile }))
vi.mock('~runtime/uiTheme', () => ({ sceneUiTheme: () => createUiTheme(),
  sceneUiShape: () => ({ corner: 1, outline: 0, speed: 1, art: host.fantasy ? styleArt('Fantasy') : undefined }),
  hasSceneUiTheme: () => false, bindUiTheme: () => {} }))
vi.mock('~runtime/hudLayout', () => ({
  HUD_COLUMN_WIDTH: 340, HUD_NOTICE_WIDTH: 440, HUD_GAP: 12, markFixedWidthWindow: () => {},
  addHudItem: (slot: string, render: () => unknown, options?: { open?: () => boolean }) => {
    host.items.push({ slot, render, open: options?.open })
    return () => {}
  }
}))
vi.mock('@dcl/sdk/react-ecs', () => ({
  default: {
    createElement: (type: unknown, props: object | null, ...children: unknown[]) => ({ type, props: { ...props, ...(children.length ? { children } : {}) } }),
    useState: (value: unknown) => [value, () => {}]
  },
  UiEntity: (props: unknown) => ({ type: 'entity', props }),
  Label: (props: unknown) => ({ type: 'label', props })
}))

interface NodeProps {
  value?: string
  fontSize?: number
  uiTransform?: { elementId?: string; height?: number }
  onMouseDown?: () => void
  children?: unknown
}

function nodes(element: unknown): NodeProps[] {
  if (Array.isArray(element)) return element.flatMap(nodes)
  if (element === null || typeof element !== 'object') return []
  const { type, props } = element as { type: unknown; props: NodeProps }
  if (typeof type === 'function') return nodes(type(props))
  return [props, ...nodes(props.children)]
}

// every text and press is named (the mobile check measures only named nodes), once; on a phone text is 20+ and
// presses 80+ tall
function measurable(drawn: NodeProps[]): NodeProps[] {
  const content = drawn.filter(node => node.value || node.onMouseDown)
  const ids = content.map(node => node.uiTransform?.elementId)
  expect(ids.every(id => typeof id === 'string' && id.length > 0), JSON.stringify(ids)).toBe(true)
  expect(new Set(ids).size).toBe(ids.length)
  if (host.mobile) {
    for (const node of content) {
      if (node.value) expect(node.fontSize, node.value).toBeGreaterThanOrEqual(20)
      if (node.onMouseDown) expect(node.uiTransform?.height, node.uiTransform?.elementId).toBeGreaterThanOrEqual(80)
    }
  }
  return content
}

beforeEach(() => {
  host.modifier = null
  host.mobile = false
  host.fantasy = false
  host.items = []
  host.systems = []
})

it.each([false, true])('keeps the instruction under a timed objective on mobile=%s', mobile => {
  host.mobile = mobile
  const theme = createUiTheme(undefined, undefined, undefined, 'Cozy')
  const width = 410
  const action = mobile ? 'Wish now! · Leave' : 'E Wish now! · F Leave'
  const hint = 'Wait for the lantern to enter the halo.'
  const text = '0/3 wishes · ' + action + '\n' + hint
  const [label] = measurable(nodes(HudObjective({ text, width, theme })))
  expect(label.value?.replace(/\s+/g, ' ')).toContain(hint)
  expect(label.value).toContain('Wish now!')
  expect(label.uiTransform?.height).toBe(hudLineHeight(text, width, theme))
})

it('keeps long objectives bounded at two rows unless the author adds a line break', () => {
  const long = 'Follow the glowing lantern through the valley. '.repeat(8)
  for (const [text, rows] of [[long, 2], ['Next goal\n' + long, 4]] as const) {
    const [label] = measurable(nodes(HudObjective({ text })))
    expect(label.value?.split('\n')).toHaveLength(rows)
    expect(label.value?.endsWith('…')).toBe(true)
  }
})

it.each([false, true])('keeps the score in a themed results headline on mobile=%s', mobile => {
  host.mobile = mobile
  host.fantasy = true
  const headline = 'Round best: 4 in a row'
  const drawn = nodes(ResultsScreen({ id: 'album', title: 'Meridian Album', headline }))
  const score = drawn.find(node => node.uiTransform?.elementId === 'album-headline')
  expect(score?.value?.replace('<b>', '')).toBe('Round best:\n4 in a row')
  expect(score?.fontSize).toBeGreaterThanOrEqual(mobile ? 20 : 13)
})

it.each([false, true])('draws a results screen with its headline, stats and action on mobile=%s', mobile => {
  host.mobile = mobile
  const again = vi.fn()
  const drawn = measurable(nodes(ResultsScreen({ id: 'results', title: 'Rooftop Run', kicker: 'Run complete', headline: '0:42.3',
    note: 'Personal best 0:40.1', stats: [{ label: 'Coins', value: '12' }, { label: 'Checkpoints', value: '3 / 3' }],
    actions: [{ label: 'Run again', onPress: again }] })))
  expect(drawn.map(node => node.value)).toEqual(expect.arrayContaining(['RUN COMPLETE', '0:42.3', 'COINS', '12', '3 / 3', 'RUN AGAIN']))
  drawn.find(node => node.uiTransform?.elementId === 'results-action-0')?.onMouseDown?.()
  expect(again).toHaveBeenCalledOnce()
})

it('prevents a held throttle from walking the player behind Retry and restores movement on close or removal', () => {
  let open = false
  const view = { title: 'Off track', actions: [{ label: 'Retry', onPress: () => { open = false } }] }
  const remove = mountResults(() => open ? view : null, { sample: view })
  const tick = () => host.systems.forEach(system => system(0))
  expect(host.modifier).toBeNull()
  open = true
  tick()
  tick()
  expect(host.modifier?.mode?.standard).toMatchObject({ disableWalk: true, disableRun: true, disableJump: true })
  view.actions[0].onPress()
  tick()
  expect(host.modifier).toBeNull()
  open = true
  tick()
  expect(host.modifier?.mode?.standard?.disableJog).toBe(true)
  remove()
  expect(host.modifier).toBeNull()
})

it.each([false, true])('shows the new round totals as soon as the results reopen on mobile=%s', mobile => {
  host.mobile = mobile
  let open = true
  let deliveries = 5
  mountResults(() => open ? {
    title: 'Junction',
    stats: [{ label: 'Delivered', value: String(deliveries) }, { label: 'Mistakes', value: deliveries ? '0' : '3' }]
  } : null, { id: 'switch-' + mobile })
  const item = host.items[host.items.length - 1]
  const totals = () => nodes(item.render()).filter(node => node.uiTransform?.elementId?.endsWith('-value')).map(node => node.value)
  expect(totals()).toEqual(['5', '0'])
  open = false
  host.systems.forEach(system => system(0))
  expect(totals()).toEqual(['5', '0'])
  deliveries = 0
  open = true
  host.systems.forEach(system => system(0))
  expect(totals()).toEqual(['0', '3'])
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1000)
  try {
    deliveries = 2
    host.systems.forEach(system => system(0))
    expect(totals()).toEqual(['0', '3'])
    clock.mockReturnValue(1500)
    expect(totals()).toEqual(['2', '0'])
  } finally {
    clock.mockRestore()
  }
})

it('makes room for the results content it draws', () => {
  const sizes = GAME_SCREEN_SIZES.desktop
  expect(resultsContentHeight(sizes, { headline: false, stats: 0 }, 12)).toBe(0)
  expect(resultsContentHeight(sizes, { headline: true, stats: 5 }, 12))
    .toBe(resultsContentHeight(sizes, { headline: true, stats: 3 }, 12))
  expect(resultsContentHeight(sizes, { headline: true, stats: 2 }, 12))
    .toBeGreaterThan(resultsContentHeight(sizes, { headline: true, stats: 0 }, 12))
})

it.each([false, true])('draws a reward that claims once on mobile=%s', mobile => {
  host.mobile = mobile
  const claim = vi.fn()
  const done = vi.fn()
  const drawn = measurable(nodes(RewardScreen({ id: 'reward', amount: 50, label: 'Coins', icon: 'assets/coin.png', onClaim: claim, onDone: done })))
  expect(drawn.some(node => node.value?.endsWith(' Coins'))).toBe(true)
  drawn.find(node => node.uiTransform?.elementId === 'reward-action-0')?.onMouseDown?.()
  expect(claim).toHaveBeenCalledOnce()
  expect(done).toHaveBeenCalledOnce()
})

it('pages a dialog, then offers its choices', () => {
  host.mobile = true
  const next = vi.fn()
  const close = vi.fn()
  const pick = vi.fn()
  const view = { speaker: 'Mana', lines: ['Welcome!', 'Ready?'], choices: [{ label: 'Not now', onPick: vi.fn() }, { label: "Let's go", onPick: pick }] }
  const first = measurable(nodes(DialogScreen({ id: 'dialog', ...view, index: 0, onNext: next, onClose: close })))
  expect(first.map(node => node.value)).toContain('NEXT')
  first.find(node => node.uiTransform?.elementId === 'dialog-action-0')?.onMouseDown?.()
  expect(next).toHaveBeenCalledOnce()
  const last = measurable(nodes(DialogScreen({ id: 'dialog', ...view, index: 1, onNext: next, onClose: close })))
  expect(last.map(node => node.value)).toEqual(expect.arrayContaining(['NOT NOW', "LET'S GO"]))
  last.find(node => node.uiTransform?.elementId === 'dialog-action-1')?.onMouseDown?.()
  expect(close).toHaveBeenCalledOnce()
  expect(pick).toHaveBeenCalledOnce()
  expect(dialogLine(view.lines, 2)).toBeNull()
})

it.each([false, true])('lists a leaderboard, or its empty line, on mobile=%s', mobile => {
  host.mobile = mobile
  const rows = [{ rank: 1, name: 'Ana', score: '120', me: true }, { rank: 2, name: 'Bo', score: '90' }]
  const drawn = measurable(nodes(LeaderboardScreen({ id: 'board', title: 'Top', rows, onClose: () => {} })))
  expect(drawn.map(node => node.value)).toEqual(expect.arrayContaining(['Ana', '120', 'Bo', '90']))
  expect(measurable(nodes(LeaderboardScreen({ id: 'board', title: 'Top', rows: [], empty: 'Nobody yet' }))).map(node => node.value)).toContain('Nobody yet')
  expect(boardRows(0, 10)).toBe(1)
  expect(boardRows(25, 10)).toBe(10)
})

it.each([false, true])('keeps the compact HUD board measurable on mobile=%s', mobile => {
  host.mobile = mobile
  const rows = Array.from({ length: 6 }, (_, i) => ({ rank: i + 1, name: `P${i}`, score: String(100 - i) }))
  const drawn = measurable(nodes(HudBoard({ id: 'leaderboard', title: 'Kills', kind: 'HIGH SCORES', rows })))
  expect(drawn.filter(node => node.uiTransform?.elementId?.startsWith('leaderboard-name-'))).toHaveLength(mobile ? 3 : 6)
})

it('cancels a pending round on exit and calls onDone once on a fresh start', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000)
  const cancelled = vi.fn()
  showCountdown(3, { onDone: cancelled })
  const modal = host.items.find(item => item.slot === 'modal')
  expect(modal?.open?.()).toBe(true)
  closeCountdown()
  expect(modal?.open?.()).toBe(false)
  expect(modal?.render()).toBeNull()
  now.mockReturnValue(1_003_100)
  host.systems.forEach(system => system(0))
  expect(cancelled).not.toHaveBeenCalled()

  const done = vi.fn()
  now.mockReturnValue(1_004_000)
  showCountdown(3, { onDone: done, title: 'Get ready' })
  expect(modal?.open?.()).toBe(true)
  expect(measurable(nodes(modal?.render())).map(node => node.value)).toEqual(['Get ready', '3'])
  now.mockReturnValue(1_007_100)
  host.systems.forEach(system => system(0))
  host.systems.forEach(system => system(0))
  expect(done).toHaveBeenCalledOnce()
  expect(nodes(modal?.render()).map(node => node.value)).toContain('GO!')
  now.mockReturnValue(1_004_000 + (3 + COUNTDOWN_GO_SECONDS) * 1000 + 10)
  host.systems.forEach(system => system(0))
  expect(modal?.open?.()).toBe(false)
  now.mockRestore()
})

it('steps a countdown second by second', () => {
  expect(countdownStep(0, 3, 'GO!')?.text).toBe('3')
  expect(countdownStep(1.5, 3, 'GO!')).toEqual({ text: '2', step: 1, since: 0.5 })
  expect(countdownStep(3.2, 3, 'GO!')?.text).toBe('GO!')
  expect(countdownStep(3.2, 3, '')).toBeNull()
  expect(countdownStep(3 + COUNTDOWN_GO_SECONDS, 3, 'GO!')).toBeNull()
})

it('draws the status HUD as a chip with its detail', () => {
  mountStatusHud('top', () => ({ label: 'Round', value: '2 / 3', detail: 'Next in 5s' }))
  const drawn = measurable(nodes(host.items[0].render()))
  expect(drawn.map(node => node.value)).toEqual(['Round', '2 / 3', 'Next in 5s'])
})

it('names Next and Close in the game\'s own language', () => {
  host.mobile = true
  const view = { speaker: 'Rayo', lines: ['¡Hola!', 'Listo?'], next: 'Siguiente', close: 'Cerrar' }
  const first = nodes(DialogScreen({ id: 'dialog', ...view, index: 0, onNext: vi.fn(), onClose: vi.fn() }))
  expect(first.map(node => node.value)).toContain('SIGUIENTE')
  const last = nodes(DialogScreen({ id: 'dialog', ...view, index: 1, onNext: vi.fn(), onClose: vi.fn() }))
  expect(last.map(node => node.value)).toContain('CERRAR')
})

// the phone check opens every window whatever its open() says, and measures what render draws
it('draws a closed dialog and results that have not come yet, so the phone check can measure them', () => {
  host.mobile = true
  host.items = []
  let over = false
  const run = { title: 'Rooftop Run', headline: '0:42.3' }
  mountResults(() => over ? run : null, { id: 'results', sample: { title: 'Rooftop Run', headline: '0:00.0' } })
  const results = host.items[host.items.length - 1]
  expect(results.open?.()).toBe(false)
  expect(nodes(results.render()).map(node => node.value)).toContain('0:00.0')
  over = true
  host.systems.forEach(system => system(0))
  over = false
  host.systems.forEach(system => system(0))
  expect(nodes(results.render()).map(node => node.value)).toContain('0:42.3')

  showDialog({ speaker: 'Rayo', lines: ['¡Hola, corredor!'] })
  const dialog = host.items[host.items.length - 1]
  closeDialog()
  expect(dialog.open?.()).toBe(false)
  expect(nodes(dialog.render()).map(node => node.value)).toContain('¡Hola, corredor!')
})
