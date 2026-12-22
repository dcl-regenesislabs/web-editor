import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EditorShell } from '@dcl-editor/contract'
import { state } from '@scene/state'
import { mount, run } from '../../test/render'
import { SceneTopbar } from './SceneTopbar'

afterEach(() => {
  run(() => {
    state.status = 'logging-in'
    state.frozen = false
  })
  delete window.editorShell
})

function shell(more: Partial<EditorShell> = {}): void {
  Object.defineProperty(window, 'editorShell', { configurable: true, value: {
    getState: async () => ({ projects: [] }),
    phonePreview: vi.fn<NonNullable<EditorShell['phonePreview']>>(async () => ({ ok: true })),
    ...more
  } as Partial<EditorShell> })
}

describe('the entry-mode top bar', () => {
  it('offers Play while the scene is paused, since entry mode has no toolbar', () => {
    run(() => {
      state.status = 'ready'
      state.frozen = true
    })
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} entry />)
    expect(view.byText('Play', 'button')).not.toBeNull()
    run(() => {
      state.frozen = false
    })
    expect(view.byText('Play', 'button')).toBeNull()
    view.unmount()
  })

  it('leaves Play to the toolbar in the whole editor', () => {
    run(() => {
      state.status = 'ready'
      state.frozen = true
    })
    const view = mount(<SceneTopbar logsOpen={false} onToggleLogs={() => {}} />)
    expect(view.byText('Play', 'button')).toBeNull()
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
