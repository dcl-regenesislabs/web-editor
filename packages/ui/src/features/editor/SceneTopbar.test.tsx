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

afterEach(() => {
  run(() => {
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

  it('puts Stop in for Play while the scene plays', () => {
    run(() => {
      state.status = 'ready'
      state.frozen = true
    })
    const bar = (playing: boolean): JSX.Element => <SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry playing={playing} fullScreen={playing} />
    const view = mount(bar(false))
    const play = view.byText('Play', 'button')
    const place = play?.nextElementSibling
    expect(view.byText('Stop', 'button')).toBeNull()
    run(() => {
      state.frozen = false
    })
    view.render(bar(true))
    const stop = view.byText('Stop', 'button')
    expect(view.byText('Play', 'button')).toBeNull()
    expect(stop).not.toBeNull()
    expect(stop).not.toBe(play)
    expect(stop?.nextElementSibling).toBe(place)
    expect(view.find('.eui-topbar.stop-only')).not.toBeNull()
    view.click(stop)
    expect(uiStop).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('does not stop on the second click of a double click on Play', () => {
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry playing fullScreen />)
    run(() => {
      view.byText('Stop', 'button')?.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }))
    })
    expect(uiStop).not.toHaveBeenCalled()
    view.unmount()
  })

  it.each([{ playing: false }, { playing: true }])('hides the chat and brings it back (playing: $playing)', ({ playing }) => {
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry playing={playing} fullScreen={playing} />)
    const toggle = view.find('.eui-topbar-assistant')
    view.click(toggle)
    expect(chrome.assistantOpen).toBe(false)
    expect(toggle?.getAttribute('aria-label')).toBe('Show the assistant')
    run(() => (aiStore.turnRunning = true))
    expect(toggle?.getAttribute('aria-label')).toBe('The assistant is working. Show it')
    view.click(toggle)
    expect(chrome.assistantOpen).toBe(true)
    expect(toggle?.getAttribute('aria-label')).toBe('Hide the assistant')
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
    expect(view.byText('Play', 'button')).toBeNull()
    expect(view.find('.eui-topbar-assistant')).toBeNull()
    view.render(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} playing />)
    expect(view.byText('Stop', 'button')).toBeNull()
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
  { mode: 'entry', entry: true, trigger: 'Phone' },
  { mode: 'advanced', entry: false, trigger: 'Preview' }
])('the $mode preview menu', ({ entry, trigger }) => {
  const open = (): ReturnType<typeof mount> => {
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry={entry} />)
    view.click(view.byText(trigger, 'button'))
    return view
  }

  it('opens the phone simulator in the tab', async () => {
    shell({ phoneLink: async () => ({ ok: false, reason: 'unavailable' }) })
    const view = open()
    view.click(view.byText('As a phone', 'button'))
    await view.settle()
    expect(window.editorShell?.phonePreview).toHaveBeenCalledWith('embedded')
    expect(view.byText('As a phone', 'button')).toBeNull()
    view.unmount()
  })

  it('offers the app QR when the shell has a phone link', async () => {
    const phoneLink = vi.fn<NonNullable<EditorShell['phoneLink']>>(async () => ({ ok: true, realm: 'https://tunnel.test/x', link: 'decentraland://open?preview=x' }))
    shell({ phoneLink })
    const view = open()
    view.click(view.byText('On your phone', 'button'))
    await view.settle()
    expect(phoneLink).toHaveBeenCalled()
    expect(document.body.textContent).toContain('Preview on your phone')
    expect(view.byText('On your phone', 'button')).toBeNull()
    view.unmount()
  })

  it('offers only the simulator without a phone link', () => {
    shell()
    const view = open()
    expect(view.byText('As a phone', 'button')).not.toBeNull()
    expect(view.byText('On your phone', 'button')).toBeNull()
    view.unmount()
  })

  it('says why the simulator did not open, and forgets it on the next open', async () => {
    shell({ phonePreview: vi.fn(async () => ({ ok: false, reason: 'no-scene' }) as const) })
    const view = open()
    view.click(view.byText('As a phone', 'button'))
    await view.settle()
    expect(view.text()).toContain('The scene is still starting')
    view.click(view.byText(trigger, 'button'))
    view.click(view.byText(trigger, 'button'))
    expect(view.text()).not.toContain('The scene is still starting')
    view.unmount()
  })
})
