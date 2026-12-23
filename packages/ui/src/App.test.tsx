import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { mount, run, type Mounted } from './test/render'
import { aiStore, prefillAssistant } from './panels/ai-store'
import { PLAY_FAILED } from '@scene/notices'
import { state } from '@scene/state'
import type { EditorShell, PhonePreviewState } from '@dcl-editor/contract'
import { chrome, setAssistantOpen, setRightOpen } from './core/chrome'
import { setStoredFlag } from './core/persist'
import { type DclEditorHost, setHost } from './engine/hosted'

vi.mock('./boot/boot', async (real) => ({ ...(await real<object>()), getBootPhase: () => 'ready', isViewportReady: () => true }))

let ui: Mounted | null = null
// a v0 host offers the whole editor: the hierarchy and the inspector are on screen
beforeEach(() => {
  setHost({ version: 0, engineConsole: async () => '', busSession: '' } as Partial<DclEditorHost> as DclEditorHost)
})
afterEach(() => {
  setHost(null)
  run(() => (aiStore.turnRunning = false))
  ui?.unmount()
  ui = null
  delete window.editorShell
  run(() => {
    setRightOpen(true)
    setAssistantOpen(true)
  })
  setStoredFlag('left', true)
})

const shown = (el: HTMLElement | null): boolean => el !== null && el.closest('[hidden]') === null

it('reopens both sidebars without restarting an embedded preview', () => {
  const preview: PhonePreviewState = { mode: 'embedded', url: 'about:blank', ready: true }
  const phonePreview = vi.fn()
  Object.defineProperty(window, 'editorShell', { configurable: true, value: {
    phonePreviewState: () => preview, phonePreview
  } satisfies Partial<EditorShell> })
  ui = mount(<App />)
  ui.click(ui.find('.eui-toolbar button[aria-label="Hide hierarchy"]'))
  ui.click(ui.find('.eui-toolbar button[aria-label="Hide inspector & assistant"]'))
  expect(shown(ui.find('.eui-left'))).toBe(false)
  expect(shown(ui.find('.eui-right-col'))).toBe(false)
  const frame = ui.find('.eui-phone-preview iframe')
  expect(frame).not.toBeNull()

  ui.click(ui.find('.eui-phone-preview button[aria-label="Show hierarchy"]'))
  ui.click(ui.find('.eui-phone-preview button[aria-label="Show inspector & assistant"]'))
  expect(shown(ui.find('.eui-left'))).toBe(true)
  expect(shown(ui.find('.eui-right-col'))).toBe(true)
  expect(ui.find('.eui-phone-preview')?.style.left).not.toBe('12px')
  expect(ui.find('.eui-phone-preview')?.style.right).not.toBe('12px')
  expect(ui.find('.eui-phone-preview iframe')).toBe(frame)
  expect(phonePreview).not.toHaveBeenCalled()
})

it('hides the editor chrome while playing and brings the same panels back on stop', () => {
  ui = mount(<App />)
  const toolbar = ui.find('.eui-toolbar')
  const left = ui.find('.eui-left')
  expect(shown(toolbar) && shown(left) && shown(ui.find('.eui-right-col'))).toBe(true)

  ui.render(<App playing />)
  expect([toolbar, left, ui.find('.eui-right-col')].map(shown)).toEqual([false, false, false])

  ui.render(<App playing={false} />)
  expect(ui.find('.eui-toolbar')).toBe(toolbar)
  expect(ui.find('.eui-left')).toBe(left)
  expect(shown(toolbar) && shown(left) && shown(ui.find('.eui-right-col'))).toBe(true)
})

it('keeps the assistant on screen for the Play its own turn started', () => {
  ui = mount(<App />)
  run(() => (aiStore.turnRunning = true))
  ui.render(<App playing />)
  run(() => (aiStore.turnRunning = false))
  expect(shown(ui.find('.eui-right-col'))).toBe(true)
  expect(shown(ui.find('.eui-toolbar'))).toBe(false)

  ui.render(<App playing={false} />)
  ui.render(<App playing />)
  expect(shown(ui.find('.eui-right-col'))).toBe(false)
})

it('does not warn about editing over a full-screen game', () => {
  ui = mount(<App playing />)
  run(() => (state.playEditWarn = true))
  expect(ui.text()).not.toContain('Editing while playing')
  expect(state.playEditWarn).toBe(false)
})

describe('the chat in entry mode', () => {
  const chat = (): HTMLElement | null => ui?.find('.eui-right-col') ?? null
  beforeEach(() => {
    setHost({ version: 1, engineConsole: async () => '', busSession: '' } as Partial<DclEditorHost> as DclEditorHost)
    Object.defineProperty(window, 'editorShell', { configurable: true, value: {
      aiSend: async () => ({ ok: true }), aiStop: async () => {}, aiReset: async () => {}, aiProviders: async () => [], onAiEvent: () => {}
    } })
  })

  it.each([{ open: true }, { open: false }])('stays as the creator left it (shown: $open) through Play, a turn and Stop', ({ open }) => {
    run(() => setAssistantOpen(open))
    ui = mount(<App />)
    const seen = [shown(chat())]
    ui.render(<App playing />)
    seen.push(shown(chat()))
    run(() => (aiStore.turnRunning = true))
    seen.push(shown(chat()))
    run(() => (aiStore.turnRunning = false))
    seen.push(shown(chat()))
    ui.render(<App playing={false} />)
    seen.push(shown(chat()))
    expect(seen).toEqual([open, open, open, open, open])
  })

  it('has a flag of its own: the whole editor hiding its dock does not hide it', () => {
    run(() => setRightOpen(false))
    ui = mount(<App />)
    expect(shown(chat())).toBe(true)
  })

  it('comes back when the creator hands it a request', () => {
    run(() => setAssistantOpen(false))
    ui = mount(<App />)
    expect(shown(chat())).toBe(false)
    run(() => prefillAssistant('Make a thumbnail for this scene'))
    expect(chrome.assistantOpen).toBe(true)
    expect(shown(chat())).toBe(true)
  })
})

it('leaves the routine notices out of Simple mode, and says there what went wrong in plain words', () => {
  setHost(null)
  ui = mount(<App />)
  const says = (notice: string): string | null | undefined => {
    run(() => (state.saveStatus = notice))
    return ui?.find('.eui-toast')?.textContent
  }
  expect(says('saved → assets/scene/main.composite')).toBeUndefined()
  expect(says('restarted')).toBeUndefined()
  expect(says(`${PLAY_FAILED}: no scene matching 'id'`)).toBe('The preview lost your scene. Wait for changes to save, then reload the page.')
  expect(says(`${PLAY_FAILED}: Error: rpc timed out`)).toBe('Your scene could not start. Press Play to try again.')
  run(() => (state.saveStatus = ''))
})
