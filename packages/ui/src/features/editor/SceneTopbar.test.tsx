import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EditorShell } from '@dcl-editor/contract'
import { state } from '@scene/state'
import { chrome, setAssistantOpen } from '../../core/chrome'
import { aiStore } from '../../panels/ai-store'
import { mount, run } from '../../test/render'
import { SceneTopbar } from './SceneTopbar'

const { uiPlay, uiStop } = vi.hoisted(() => ({ uiPlay: vi.fn(async () => {}), uiStop: vi.fn(async () => {}) }))
vi.mock('../../actions/playback', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../actions/playback')>()),
  uiPlay,
  uiStop
}))

const restarting = vi.hoisted(() => ({ now: false }))
vi.mock('../../boot/boot', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../boot/boot')>()),
  isRestarting: () => restarting.now
}))

afterEach(() => {
  run(() => {
    restarting.now = false
    state.status = 'logging-in'
    state.frozen = false
    aiStore.turnRunning = false
    setAssistantOpen(true)
  })
  delete window.editorShell
  vi.clearAllMocks()
})

function shell(more: Partial<EditorShell> = {}): void {
  Object.defineProperty(window, 'editorShell', { configurable: true, value: {
    getState: async () => ({ projects: [] }),
    phonePreview: vi.fn<NonNullable<EditorShell['phonePreview']>>(async () => ({ ok: true })),
    ...more
  } as Partial<EditorShell> })
}

describe('the entry-mode top bar', () => {
  it('draws the sync status as a pill, and leaves the whole editor its chip', async () => {
    shell({ syncStatus: async () => ({ account: 'on', state: 'synced', revision: 1, projects: { plaza: { state: 'synced' } } }) })
    for (const entry of [true, false]) {
      const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} project="plaza" entry={entry} />)
      await vi.waitFor(() => expect(view.all('.eui-autosave').map((c) => c.textContent)).toEqual(['Synced']))
      expect(view.all('.eui-autosave.pill')).toHaveLength(entry ? 1 : 0)
      view.unmount()
    }
  })

  it('always has Play, off until the scene can take it', () => {
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry />)
    const play = view.byText('Play', 'button')
    const off = (): boolean => play instanceof HTMLButtonElement && play.disabled
    expect(off()).toBe(true)
    run(() => {
      state.status = 'ready'
      state.frozen = true
    })
    expect(off()).toBe(false)
    run(() => {
      state.status = 'loading-snapshot'
    })
    expect(off()).toBe(true)
    expect(view.byText('Play', 'button')).toBe(play)
    view.unmount()
  })

  const side = (view: ReturnType<typeof mount>, name: 'Edit' | 'Play'): HTMLButtonElement | null => {
    const button = view.byText(name, 'button')
    return button instanceof HTMLButtonElement ? button : null
  }
  const marked = (view: ReturnType<typeof mount>): string[] =>
    view.all('.eui-topbar-mode button[aria-pressed="true"]').map((b) => b.textContent?.trim() ?? '')

  it('has Edit and Play always in sight, with the side the creator is in marked', () => {
    run(() => {
      state.status = 'ready'
      state.frozen = true
    })
    const bar = (playing: boolean): JSX.Element => <SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry playing={playing} fullScreen={playing} />
    const view = mount(bar(false))
    expect(marked(view)).toEqual(['Edit'])
    view.click(side(view, 'Edit'))
    expect(uiPlay).not.toHaveBeenCalled()
    view.click(side(view, 'Play'))
    expect(uiPlay).toHaveBeenCalledTimes(1)
    run(() => {
      state.frozen = false
    })
    view.render(bar(true))
    expect(marked(view)).toEqual(['Play'])
    expect(view.find('.eui-topbar.in-play')).not.toBeNull()
    // the second click of a double click on Play lands on Play again
    view.click(side(view, 'Play'))
    expect(uiPlay).toHaveBeenCalledTimes(1)
    expect(uiStop).not.toHaveBeenCalled()
    view.click(side(view, 'Edit'))
    expect(uiStop).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('is back in Edit while the scene starts over, and takes no press until it has', () => {
    run(() => {
      state.status = 'ready'
      state.frozen = false
      restarting.now = true
    })
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry playing fullScreen />)
    expect(marked(view)).toEqual(['Edit'])
    expect(side(view, 'Play')?.disabled).toBe(true)
    // it would not pause: the scene is still playing
    run(() => {
      restarting.now = false
      state.frozen = true
      state.frozen = false
    })
    expect(marked(view)).toEqual(['Play'])
    expect(side(view, 'Edit')?.disabled).toBe(false)
    view.unmount()
  })

  it('does not keep the focus of a mouse press on the switch, for a jump (Space) to press again', () => {
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry playing fullScreen />)
    const play = side(view, 'Play')
    play?.focus()
    run(() => {
      play?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    })
    expect(document.activeElement).not.toBe(play)
    view.unmount()
  })

  it.each([{ playing: false }, { playing: true }])('hides the chat and brings it back (playing: $playing)', ({ playing }) => {
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry playing={playing} fullScreen={playing} />)
    const toggle = view.find('.eui-topbar-assistant')
    const said = (): Array<string | null | undefined> => ['aria-label', 'aria-pressed', 'data-tip'].map((name) => toggle?.getAttribute(name))
    view.click(toggle)
    expect(chrome.assistantOpen).toBe(false)
    expect(said()).toEqual(['Assistant', 'false', 'Show the assistant'])
    run(() => (aiStore.turnRunning = true))
    expect(said()).toEqual(['Assistant, working', 'false', 'The assistant is working. Show it'])
    view.click(toggle)
    expect(chrome.assistantOpen).toBe(true)
    expect(said()).toEqual(['Assistant', 'true', 'Hide the assistant'])
    view.unmount()
  })

  it('does not keep the focus of a mouse press on the chat toggle, for a jump (Space) to press again', () => {
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry playing fullScreen />)
    const toggle = view.find('.eui-topbar-assistant')
    toggle?.focus()
    run(() => {
      toggle?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    })
    expect(document.activeElement).not.toBe(toggle)
    view.unmount()
  })

  it('leaves Play and the chat to the toolbar in the whole editor', () => {
    run(() => {
      state.status = 'ready'
      state.frozen = true
    })
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} />)
    expect(view.find('.eui-topbar-mode')).toBeNull()
    expect(view.find('.eui-topbar-assistant')).toBeNull()
    view.render(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} playing />)
    expect(view.find('.eui-topbar-mode')).toBeNull()
    view.unmount()
  })
})

// Scene settings is the only way to rename a scene from inside the editor, so Simple mode needs it too.
describe.each([{ mode: 'entry', entry: true }, { mode: 'advanced', entry: false }])('the $mode settings menu', ({ entry }) => {
  it('opens Scene settings', () => {
    shell({ sceneSettings: vi.fn<NonNullable<EditorShell['sceneSettings']>>(() => new Promise(() => {})) })
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} project="p1" entry={entry} />)
    view.click(document.querySelector('button[aria-label="Settings"]'))
    view.click(view.byText('Scene settings…', 'button'))
    expect(window.editorShell?.sceneSettings).toHaveBeenCalledWith('p1')
    view.unmount()
  })
})

// The same menu in both modes: the simulator in this tab, and the QR for the app when the
// shell can tunnel the scene to a phone.
describe.each([
  { mode: 'entry', entry: true, trigger: 'Phone', here: 'Try it here', app: 'Open on your phone', title: 'Open on your phone' },
  { mode: 'advanced', entry: false, trigger: 'Preview', here: 'As a phone', app: 'On your phone', title: 'Preview on your phone' }
])('the $mode preview menu', ({ entry, trigger, here, app, title }) => {
  const item = (view: ReturnType<typeof mount>, label: string): HTMLElement | null =>
    view.all('.eui-topbar-menu .eui-menu-item').find((b) => (b.querySelector('.lbl') ?? b).textContent === label) ?? null

  const open = (): ReturnType<typeof mount> => {
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry={entry} />)
    view.click(view.byText(trigger, 'button'))
    return view
  }

  it('opens the phone simulator in the tab', async () => {
    shell({ phoneLink: async () => ({ ok: false, reason: 'unavailable' }) })
    const view = open()
    view.click(item(view, here))
    await view.settle()
    expect(window.editorShell?.phonePreview).toHaveBeenCalledWith('embedded')
    expect(item(view, here)).toBeNull()
    view.unmount()
  })

  it('offers the app QR when the shell has a phone link', async () => {
    const phoneLink = vi.fn<NonNullable<EditorShell['phoneLink']>>(async () => ({ ok: true, realm: 'https://tunnel.test/x', link: 'decentraland://open?preview=x' }))
    shell({ phoneLink })
    const view = open()
    view.click(item(view, app))
    await view.settle()
    expect(phoneLink).toHaveBeenCalled()
    expect(document.body.textContent).toContain(title)
    expect(item(view, app)).toBeNull()
    view.unmount()
  })

  it('offers only the simulator without a phone link', () => {
    shell()
    const view = open()
    expect(item(view, here)).not.toBeNull()
    expect(item(view, app)).toBeNull()
    view.unmount()
  })

  it('says why the simulator did not open, and forgets it on the next open', async () => {
    shell({ phonePreview: vi.fn(async () => ({ ok: false, reason: 'no-scene' }) as const) })
    const view = open()
    view.click(item(view, here))
    await view.settle()
    expect(view.text()).toContain('The scene is still starting')
    view.click(view.byText(trigger, 'button'))
    view.click(view.byText(trigger, 'button'))
    expect(view.text()).not.toContain('The scene is still starting')
    view.unmount()
  })
})

describe("Simple mode's QR dialog", () => {
  const LINK = 'decentraland://open?preview=https%3A%2F%2Ftunnel.test%2Fx'
  const dialog = async (phoneLink: NonNullable<EditorShell['phoneLink']>): Promise<ReturnType<typeof mount>> => {
    shell({ phoneLink })
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry />)
    view.click(view.byText('Phone', 'button'))
    view.click(view.all('.eui-topbar-menu .eui-menu-item')[1])
    await view.settle()
    return view
  }

  it('never writes the link out, and offers to copy it only when asked', async () => {
    const view = await dialog(async () => ({ ok: true, realm: 'https://tunnel.test/x', link: LINK }))
    expect(document.body.textContent).toContain('Scan it with your phone’s camera')
    expect(view.byText('Copy link', 'button')).toBeNull()
    view.click(view.byText('Can’t scan it?', 'button'))
    expect(view.byText('Copy link', 'button')).not.toBeNull()
    expect(document.body.textContent).not.toContain('decentraland://')
    view.unmount()
  })

  it('says why there is no code, and asks for another', async () => {
    const phoneLink = vi.fn<NonNullable<EditorShell['phoneLink']>>()
      .mockResolvedValueOnce({ ok: false, reason: 'no-scene' })
      .mockResolvedValue({ ok: true, realm: 'https://tunnel.test/x', link: LINK })
    const view = await dialog(phoneLink)
    expect(document.body.textContent).toContain('The scene is still starting')
    view.click(view.byText('Try again', 'button'))
    await view.settle()
    expect(phoneLink).toHaveBeenCalledTimes(2)
    expect(document.body.textContent).toContain('Scan it with your phone’s camera')
    view.unmount()
  })
})
