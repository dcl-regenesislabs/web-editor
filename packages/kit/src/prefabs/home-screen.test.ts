import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HomeBackdrop, HomeButton, hideHomeScreen, homeScreenOpen, mountHomeScreen, showHomeScreen } from '../../prefabs/home-screen/scripts/home'
import { HOME_PIECES, coverOf, homePicture, titleLines } from '../../runtime-modules/pure/homeArt'

const host = vi.hoisted(() => ({ phone: false, still: false, held: 0, layers: [] as Array<number | undefined>, systems: [] as Array<() => void>, open: [] as Array<() => boolean> }))
vi.mock('@dcl/sdk/react-ecs', () => ({
  default: { createElement: (type: unknown, props: unknown, ...children: unknown[]) => ({ type, props: { ...(props as object), children } }) },
  ReactEcsRenderer: { addUiRenderer: (_entity: unknown, _render: unknown, options: { zIndex?: number }) => { host.layers.push(options.zIndex) } },
  UiEntity: 'entity'
}))
vi.mock('@dcl/sdk/ecs', () => ({ engine: { RootEntity: 0, addEntity: () => 9, addSystem: (run: () => void) => { host.systems.push(run) } }, UiCanvasInformation: { getOrNull: () => null } }))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => host.phone }))
vi.mock('~runtime/dclText', () => ({ DclText: 'text' }))
vi.mock('~runtime/hudLayout', () => ({ addHudItem: (_slot: string, _render: unknown, options: { open: () => boolean }) => { host.open.push(options.open); return () => {} } }))
vi.mock('~runtime/playerControls', () => ({ lockTravel: () => { host.held++; return () => { host.held-- } } }))
vi.mock('~runtime/uiMotion', () => ({ motionStill: () => host.still }))
vi.mock('~runtime/uiTheme', () => ({ sceneUiTheme: () => ({}) }))

interface Drawn { id: string; value?: string; src?: string; press?: () => void; left: number; top: number; width: number; height: number }
const record = (value: unknown): Record<string, unknown> => typeof value === 'object' && value !== null ? value as Record<string, unknown> : {}
function drawn(node: unknown, out: Drawn[] = []): Drawn[] {
  if (Array.isArray(node)) { for (const child of node) drawn(child, out); return out }
  if (typeof node !== 'object' || node === null) return out
  const { type, props: given } = record(node)
  const props = record(given)
  if (typeof type === 'function') return drawn((type as (props: unknown) => unknown)(props), out)
  const box = record(props.uiTransform), at = record(box.position)
  const id = typeof props.id === 'string' ? props.id : typeof box.elementId === 'string' ? box.elementId : undefined
  if (id !== undefined) out.push({ id, value: props.value as string | undefined, src: record(record(props.uiBackground).texture).src as string | undefined, press: props.onMouseDown as (() => void) | undefined,
    left: Number(at.left ?? 0), top: Number(at.top ?? 0), width: Number(box.width ?? 0), height: Number(box.height ?? 0) })
  return drawn(props.children, out)
}
const ids = (node: unknown): string[] => drawn(node).map((item) => item.id)
const find = (node: unknown, id: string): Drawn | undefined => drawn(node).find((item) => item.id === id)
const pass = (ms: number): void => { for (let left = ms; left > 0; left -= 50) { vi.advanceTimersByTime(50); for (const run of host.systems) run() } }
const art = { drawing: '', text: '#FFFFFF', rim: '#7A123C', spark: '#FFE08A', drift: 'down' }

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }); mountHomeScreen('custom/home_screen', art) })
afterEach(() => { hideHomeScreen(); host.phone = false; host.still = false; vi.useRealTimers() })

describe('home screen', () => {
  it('covers the HUD, holds the player and starts the game once, behind the black', () => {
    const onPlay = vi.fn()
    expect(HomeBackdrop()).toBeNull()
    showHomeScreen({ title: 'Lunar Ices', line: 'Serve them all', play: 'Play', onPlay })
    expect(host.layers).toEqual([9])
    expect(host.held).toBe(1)
    pass(3000)
    expect(onPlay).not.toHaveBeenCalled()
    expect(find(HomeButton(), 'home-line')?.value).toBe('Serve them all')
    const press = find(HomeButton(), 'home-play')?.press
    press?.()
    press?.()
    pass(700)
    expect(onPlay).not.toHaveBeenCalled()
    pass(200)
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(host.held).toBe(0)
    expect(ids(HomeBackdrop())).not.toContain('home-view')
    expect(host.open[0]()).toBe(true)
    pass(1000)
    expect(homeScreenOpen()).toBe(false)
    expect(host.open[0]()).toBe(false)
    expect(onPlay).toHaveBeenCalledTimes(1)
  })

  it('goes away without starting, and lets the player go', () => {
    const onPlay = vi.fn()
    showHomeScreen({ title: 'A', play: 'Play', onPlay })
    showHomeScreen({ title: 'B', play: 'Play', onPlay })
    expect(host.held).toBe(1)
    hideHomeScreen()
    pass(3000)
    expect(host.held).toBe(0)
    expect(onPlay).not.toHaveBeenCalled()
  })

  it('stays open when the game shows it again as it starts', () => {
    showHomeScreen({ title: 'A', play: 'Play', onPlay: () => showHomeScreen({ title: 'B', play: 'Play', onPlay: () => {} }) })
    pass(3000)
    find(HomeButton(), 'home-play')?.press?.()
    pass(3000)
    expect(homeScreenOpen()).toBe(true)
    expect(host.held).toBe(1)
  })

  it('writes the title only when there is no drawn logo', () => {
    showHomeScreen({ title: 'Lunar Ices', play: 'Play', onPlay: () => {} })
    pass(3000)
    expect(find(HomeBackdrop(), 'home-title-0')?.value).toBe('LUNAR')
    mountHomeScreen('custom/home_screen', { ...art, drawing: '0123abcd' })
    expect(ids(HomeBackdrop())).not.toContain('home-title')
    expect(find(HomeBackdrop(), 'home-logo')?.src).toBe('assets/images/home-screen/0123abcd-logo.png')
  })

  it('keeps the button and its line on the screen of a computer and of a phone, over no other piece', () => {
    for (const [phone, height] of [[false, 1080], [true, 720]] as const) {
      host.phone = phone
      showHomeScreen({ title: 'A', line: 'B', play: 'Play', onPlay: () => {} })
      pass(3200)
      const button = find(HomeButton(), 'home-play'), logo = find(HomeBackdrop(), 'home-title')
      const away = (height - height * 0.86) / 2
      expect(button).toBeDefined()
      expect((button?.top ?? 0) + (button?.height ?? 0)).toBeLessThan(height * 0.86 - 40)
      expect((logo?.top ?? 0) + (logo?.height ?? 0)).toBeLessThan((button?.top ?? 0) + away)
      hideHomeScreen()
    }
  })

  it('takes a press on the button from the screen behind it too, as the phone client gives it', () => {
    for (const [phone, width, height] of [[false, 1920, 1080], [true, 1600, 720]] as const) {
      host.phone = phone
      const onPlay = vi.fn()
      showHomeScreen({ title: 'A', play: 'Play', onPlay })
      expect(find(HomeBackdrop(), 'home-press')).toBeUndefined()
      pass(3000)
      const behind = find(HomeBackdrop(), 'home-press'), button = find(HomeButton(), 'home-play'), box = find(HomeButton(), 'home-window')
      expect(Math.abs((behind?.left ?? 0) - (width - (box?.width ?? 0)) / 2 - (button?.left ?? 0))).toBeLessThan(25)
      expect(Math.abs((behind?.top ?? 0) - (height - (box?.height ?? 0)) / 2 - (button?.top ?? 0))).toBeLessThan(10)
      behind?.press?.()
      pass(1000)
      expect(onPlay).toHaveBeenCalledTimes(1)
      hideHomeScreen()
    }
  })

  it('waits for the prefab when the game\'s script runs first, and starts the game without it when there is none', () => {
    const state = (globalThis as unknown as Record<string, { mounted: boolean }>).__dclHomeScreen_v1
    const onPlay = vi.fn(), error = vi.spyOn(console, 'error').mockImplementation(() => {})
    state.mounted = false
    showHomeScreen({ title: 'A', play: 'Play', onPlay })
    expect(host.held).toBe(0)
    pass(1000)
    mountHomeScreen('custom/home_screen', art)
    expect(host.held).toBe(1)
    pass(3000)
    expect(onPlay).not.toHaveBeenCalled()
    expect(homeScreenOpen()).toBe(true)
    hideHomeScreen()
    state.mounted = false
    showHomeScreen({ title: 'A', play: 'Play', onPlay })
    pass(3000)
    expect(onPlay).toHaveBeenCalledTimes(1)
    expect(host.held).toBe(0)
    expect(homeScreenOpen()).toBe(false)
    expect(error).toHaveBeenCalledTimes(1)
    error.mockRestore()
    state.mounted = true
  })

  it('shows a sample to the mobile check while it is closed', () => {
    expect(HomeButton()).toBeNull()
    host.still = true
    expect(ids(HomeButton())).toEqual(expect.arrayContaining(['home-window', 'home-play', 'home-play-text', 'home-line']))
  })
})

describe('home art', () => {
  it('names a drawing\'s pictures, or the prefab\'s own', () => {
    expect(homePicture('back', '0123abcd', 'custom/home_screen')).toBe('assets/images/home-screen/0123abcd-back.jpg')
    expect(homePicture('hero', '', 'custom/home_screen')).toBe('custom/home_screen/images/hero.png')
    expect(homePicture('hero', '../x', '')).toBe('images/hero.png')
  })

  it('covers any screen without stretching or leaving the picture', () => {
    for (const screen of [{ width: 1920, height: 1080 }, { width: 1600, height: 720 }, { width: 800, height: 1000 }]) for (const x of [-1, 0, 1]) {
      const { u, v } = coverOf(screen, 1.06, { x, y: x })
      for (const edge of [...u, ...v]) { expect(edge).toBeGreaterThanOrEqual(-1e-9); expect(edge).toBeLessThanOrEqual(1 + 1e-9) }
      expect((u[1] - u[0]) * HOME_PIECES.back.width / ((v[1] - v[0]) * HOME_PIECES.back.height)).toBeCloseTo(screen.width / screen.height, 5)
    }
  })

  it('breaks a title where its two lines are most alike', () => {
    expect(titleLines('Kraken')).toEqual(['Kraken'])
    expect(titleLines('The Last Lantern')).toEqual(['The Last', 'Lantern'])
  })
})
