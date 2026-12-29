import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LivingCurtain, LivingResults, LivingScreen, flyToken, hideLivingResult, mountLivingHud, setLivingHud, showLivingResult } from '../../prefabs/living-hud/scripts/hud'
import { PHONE_EXPLORER_BUTTONS, PHONE_SCREEN_INSET } from '../../runtime-modules/pure/phoneControls'
import { lineRoom } from '../../runtime-modules/pure/textFit'
import { LEVEL_STEPS, edgesAt, livingPicture, readLevel, writeLevel, type VesselLevel } from '../../runtime-modules/pure/livingArt'

const host = vi.hoisted(() => ({ phone: false, still: false, layers: [] as Array<number | undefined>, systems: [] as Array<(dt: number) => void> }))
vi.mock('@dcl/sdk/react-ecs', () => ({
  default: { createElement: (type: unknown, props: unknown, ...children: unknown[]) => ({ type, props: { ...(props as object), children } }) },
  ReactEcsRenderer: { addUiRenderer: (_entity: unknown, _render: unknown, options: { zIndex?: number }) => { host.layers.push(options.zIndex) } },
  UiEntity: 'entity'
}))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { RootEntity: 0, CameraEntity: 1, addEntity: () => 9, addSystem: (run: (dt: number) => void) => { host.systems.push(run) } },
  Transform: { getOrNull: () => null }, UiCanvasInformation: { getOrNull: () => null }
}))
vi.mock('@dcl/sdk/math', () => ({ Vector3: {}, Quaternion: {} }))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => host.phone }))
vi.mock('~runtime/dclText', () => ({ DclText: 'text' }))
vi.mock('~runtime/hudLayout', () => ({ addHudItem: () => () => {} }))
vi.mock('~runtime/uiMotion', () => ({ motionStill: () => host.still }))
vi.mock('~runtime/uiTheme', () => ({ sceneUiTheme: () => ({}) }))

interface Drawn { id: string; value?: string; size?: number; src?: string; press?: () => void; left: number; top: number; width: number; height: number; alpha?: number }
const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
function drawn(node: unknown, out: Drawn[] = []): Drawn[] {
  if (Array.isArray(node)) { for (const child of node) drawn(child, out); return out }
  if (typeof node !== 'object' || node === null) return out
  const { type, props: given } = record(node)
  const props = record(given)
  if (typeof type === 'function') return drawn((type as (props: unknown) => unknown)(props), out)
  const box = record(props.uiTransform), at = record(box.position)
  const id = typeof props.id === 'string' ? props.id : typeof box.elementId === 'string' ? box.elementId : undefined
  if (id !== undefined) out.push({ id, value: props.value as string | undefined, size: props.size as number | undefined, src: record(record(props.uiBackground).texture).src as string | undefined, press: props.onMouseDown as (() => void) | undefined,
    left: Number(at.left ?? 0), top: Number(at.top ?? 0), width: Number(box.width ?? 0), height: Number(box.height ?? 0), alpha: record(record(props.uiBackground).color).a as number | undefined })
  return drawn(props.children, out)
}
const ids = (node: unknown): string[] => drawn(node).map((item) => item.id)
const find = (node: unknown, id: string): Drawn | undefined => drawn(node).find((item) => item.id === id)
const settle = (): void => { for (let i = 0; i < 100; i++) for (const run of host.systems) run(0.1) }

beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 })
  mountLivingHud('custom/living_hud', { drawing: '', text: '#33102B', accent: '#FA228D', light: '#FFF8EA', rim: '#32071C', liquid: '#D86493', level: '', face: '' })
})
afterEach(() => { setLivingHud(null); hideLivingResult(); host.phone = false; host.still = false; vi.useRealTimers() })

describe('living HUD', () => {
  it('draws only what the game has', () => {
    expect(LivingScreen()).toBeNull()
    setLivingHud({ time: { left: 61, total: 90 } })
    expect(find(LivingScreen(), 'living-time')?.value).toBe('1:01')
    expect(ids(LivingScreen())).not.toContain('living-vessel')
    expect(LivingCurtain()).toBeNull()
    setLivingHud({ health: { now: 3, max: 4 }, goal: { got: 1, of: 5 } })
    expect(ids(LivingScreen())).toEqual(expect.arrayContaining(['living-vessel', 'living-mark-0', 'living-mark-4']))
    expect(ids(LivingScreen())).not.toContain('living-clock')
  })

  it('empties the vessel and brings the curtain down behind every other HUD', () => {
    setLivingHud({ health: { now: 100, max: 100 } })
    settle()
    expect(LivingCurtain()).toBeNull()
    const full = find(LivingScreen(), 'living-vessel-full')?.top ?? 0
    setLivingHud({ health: { now: 20, max: 100 } })
    settle()
    vi.advanceTimersByTime(5000)
    expect(find(LivingScreen(), 'living-vessel-full')?.top).toBeGreaterThan(full + 100)
    expect(ids(LivingCurtain())).toEqual(['living-curtain'])
    expect(host.layers.filter((layer) => (layer ?? 0) < 0)).toHaveLength(1)
  })

  it('does not take a slow drain for a hit', () => {
    setLivingHud({ health: { now: 100, max: 100 } })
    settle()
    vi.advanceTimersByTime(5000)
    setLivingHud({ health: { now: 99, max: 100 } })
    expect(LivingCurtain()).toBeNull()
    setLivingHud({ health: { now: 90, max: 100 } })
    expect(LivingCurtain()).not.toBeNull()
  })

  it('flies what was collected to its mark, and counts a long goal on one', () => {
    setLivingHud({ goal: { got: 1, of: 5 } })
    flyToken({ x: 0, y: 0, z: 0 }, 0)
    expect(ids(LivingScreen())).toContain('living-flight-0-2')
    vi.advanceTimersByTime(1000)
    settle()
    expect(ids(LivingScreen()).some((id) => id.startsWith('living-flight-'))).toBe(false)
    setLivingHud({ goal: { got: 3, of: 40 } })
    expect(find(LivingScreen(), 'living-count')?.value).toBe('3/40')
    expect(ids(LivingScreen())).not.toContain('living-mark-1')
  })

  it('does not show a long goal\'s mark as collected before something is', () => {
    const shown = (): boolean => drawn(LivingScreen()).some((item) => item.id === 'living-mark-0-full' && item.alpha === 1)
    setLivingHud({ goal: { got: 0, of: 40 } })
    expect(shown()).toBe(false)
    setLivingHud({ goal: { got: 1, of: 40 } })
    flyToken({ x: 0, y: 0, z: 0 }, 0)
    expect(shown()).toBe(false)
    vi.advanceTimersByTime(1000)
    settle()
    expect(shown()).toBe(true)
  })

  it('lands a flight with no goal on screen, or with the results open', () => {
    setLivingHud({ goal: { got: 1, of: 5 } })
    flyToken({ x: 0, y: 0, z: 0 }, 0)
    showLivingResult({ won: true, title: 'Done', again: 'Again', onAgain: () => {} })
    vi.advanceTimersByTime(1000)
    settle()
    hideLivingResult()
    expect(drawn(LivingScreen()).find((item) => item.id === 'living-mark-0-full')?.alpha).toBe(1)
  })

  it('says in the results how much of a long goal was collected', () => {
    showLivingResult({ won: false, title: 'Time is up', got: 3, of: 40, again: 'Again', onAgain: () => {} })
    vi.advanceTimersByTime(5000)
    expect(find(LivingResults(), 'living-result-count')?.value).toBe('3/40')
    expect(ids(LivingResults())).not.toContain('living-result-mark-0-full')
  })

  it('keeps clear of a phone\'s notch and of the explorer\'s buttons', () => {
    host.phone = true
    setLivingHud({ time: { left: 30, total: 90 }, goal: { got: 1, of: 5 } })
    for (let i = 0; i < 20; i++) {
      vi.advanceTimersByTime(130)
      for (const item of drawn(LivingScreen())) if (/^living-(eater-|strip|mark-\d+-)/.test(item.id)) expect(item.top).toBeGreaterThanOrEqual(PHONE_SCREEN_INSET.top)
    }
    setLivingHud(null)
    showLivingResult({ won: true, title: 'Done', got: 3, of: 5, again: 'Again', onAgain: () => {} })
    vi.advanceTimersByTime(5000)
    const parts = drawn(LivingResults()), box = parts.find((item) => item.id === 'living-result'), away = (720 - (box?.height ?? 0)) / 2
    const panel = parts.find((item) => item.id === 'living-result-panel'), again = parts.find((item) => item.id === 'living-result-again'), eater = parts.find((item) => item.id === 'living-result-eater-open')
    expect(away + (panel?.top ?? 0)).toBeGreaterThanOrEqual(PHONE_EXPLORER_BUTTONS[1] + PHONE_EXPLORER_BUTTONS[3])
    expect(away + (eater?.top ?? 0)).toBeGreaterThanOrEqual(PHONE_SCREEN_INSET.top - 1)
    expect(away + (again?.top ?? 0) + (again?.height ?? 0)).toBeLessThanOrEqual(720 - PHONE_SCREEN_INSET.bottom)
  })

  it('opens the results out of the parcel, hides the HUD under them and starts again once', () => {
    const again = vi.fn()
    setLivingHud({ health: { now: 1, max: 4 }, time: { left: 0, total: 90 } })
    showLivingResult({ won: true, title: 'The treasure is yours!', score: 1200, unit: 'pts', got: 2, of: 3, again: 'Sail again', onAgain: again })
    expect(LivingScreen()).toBeNull()
    expect(LivingCurtain()).toBeNull()
    vi.advanceTimersByTime(300)
    expect(ids(LivingResults())).toEqual(['living-result', 'living-result-parcel'])
    vi.advanceTimersByTime(5000)
    expect(find(LivingResults(), 'living-result-title')?.value).toBe('The treasure is yours!')
    expect(find(LivingResults(), 'living-result-score')?.value).toBe('1200 pts')
    find(LivingResults(), 'living-result-again')?.press?.()
    expect(again).toHaveBeenCalledOnce()
    expect(LivingResults()).toBeNull()
  })

  it('sets a long title smaller instead of cutting it', () => {
    const titleOf = (title: string): Drawn | undefined => {
      showLivingResult({ won: false, title, again: 'Again', onAgain: () => {} })
      vi.advanceTimersByTime(5000)
      return find(LivingResults(), 'living-result-title')
    }
    const short = titleOf('You won')?.size ?? 0
    const long = titleOf('The ghosts keep the gold')
    expect(long?.size).toBeLessThan(short)
    expect(lineRoom(long?.value ?? '', long?.size ?? 0)).toBeLessThanOrEqual(1180 * 0.64 * 0.94)
  })

  it('shows the editor\'s mobile check its open window, inside a phone\'s height', () => {
    host.phone = true
    host.still = true
    const box = find(LivingResults(), 'living-result')
    expect(ids(LivingResults())).toContain('living-result-again')
    expect(box?.width).toBeLessThan(1000)
  })
})

describe('living art', () => {
  it('writes and reads back where a vessel\'s contents are', () => {
    const level: VesselLevel = { top: 0.2, foot: 0.9, edges: Array.from({ length: LEVEL_STEPS }, (_, i) => [0.3 - i * 0.02, 0.7 + i * 0.02]) }
    expect(readLevel(writeLevel(level))).toEqual({ ...level, edges: level.edges.map((sides) => sides.map((side) => expect.closeTo(side, 3))) })
    expect(edgesAt(level, 0)[0]).toBeCloseTo(0.3)
    expect(edgesAt(level, 0.9)[1]).toBeCloseTo(0.84)
    for (const bad of [undefined, '', '1 2 3', writeLevel({ ...level, foot: 0.21 })]) expect(readLevel(bad)).toBeNull()
  })

  it('draws a game\'s own pictures, or the prefab\'s when there is no drawing', () => {
    expect(livingPicture('token', 'e2654c6b', 'custom/living_hud')).toBe('assets/images/living-hud/e2654c6b-token.png')
    expect(livingPicture('token', '../x', 'custom/living_hud')).toBe('custom/living_hud/images/token.png')
  })
})
