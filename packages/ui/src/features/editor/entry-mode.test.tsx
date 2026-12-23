import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type DclEditorHost, setHost } from '../../engine/hosted'
import { chrome, setAdvanced } from '../../core/chrome'
import { mount, run } from '../../test/render'
import { advancedOffered, entryMode, showAdvanced } from './entry-mode'
import { useEntryMode } from './use-entry-mode'

const toScene = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('../../engine/bus', async (real) => ({ ...(await real<object>()), sendToScene: toScene }))

const shellHost = window as unknown as { editorShell?: { aiSend: () => Promise<void> } }
const webHost = (features?: { advanced?: boolean }): DclEditorHost =>
  ({ version: 1, engineConsole: async () => '', features }) as Partial<DclEditorHost> as DclEditorHost

beforeEach(() => {
  shellHost.editorShell = { aiSend: async () => {} }
})

afterEach(() => {
  setHost(null)
  delete shellHost.editorShell
  run(() => {
    chrome.advanced = null
  })
})

describe('entry mode', () => {
  it('is where the editor starts', () => {
    setHost(webHost({ advanced: true }))
    expect(entryMode()).toBe(true)
  })

  it('follows the creator once they pick, where advanced is offered', () => {
    run(() => setAdvanced(true))
    setHost(webHost({ advanced: true }))
    expect(entryMode()).toBe(false)
    run(() => setAdvanced(false))
    expect(entryMode()).toBe(true)
  })

  it('needs an assistant to leave for: without one, advanced is all an offering host shows', () => {
    setHost(webHost({ advanced: true }))
    delete shellHost.editorShell
    expect(entryMode()).toBe(false)
  })

  it('leaves for the whole editor when something reveals one of its panels', () => {
    setHost(webHost({ advanced: true }))
    run(showAdvanced)
    expect(chrome.advanced).toBe(true)
    expect(entryMode()).toBe(false)
  })
})

it('turns the gizmos off in the scene in Simple mode, and on again in Advanced', () => {
  const Page = (): JSX.Element => <p>{useEntryMode() ? 'simple' : 'advanced'}</p>
  setHost(webHost({ advanced: true }))
  const view = mount(<Page />)
  expect(view.text()).toBe('simple')
  expect(toScene).toHaveBeenLastCalledWith({ type: 'set-flags', showGizmos: false })
  run(showAdvanced)
  expect(view.text()).toBe('advanced')
  expect(toScene).toHaveBeenLastCalledWith({ type: 'set-flags', showGizmos: true })
  run(() => setAdvanced(false))
  expect(toScene).toHaveBeenLastCalledWith({ type: 'set-flags', showGizmos: false })
  view.unmount()
})

describe('advanced', () => {
  it('is offered by a v0 host, and by a v1 host only when its features say so', () => {
    setHost(webHost({ advanced: true }))
    expect(advancedOffered()).toBe(true)
    for (const features of [undefined, {}, { advanced: false }]) {
      setHost(webHost(features))
      expect(advancedOffered()).toBe(false)
    }
    // a v0 host has no assistant: it stays the whole editor, as before features
    setHost({ version: 0, engineConsole: async () => '' } as Partial<DclEditorHost> as DclEditorHost)
    expect(advancedOffered()).toBe(true)
  })

  it('stays out of reach where it is not offered: a remembered pick, a reveal, no assistant', () => {
    setHost(webHost())
    run(() => setAdvanced(true))
    expect(entryMode()).toBe(true)
    run(() => {
      chrome.advanced = null
    })
    run(showAdvanced)
    expect(chrome.advanced).toBe(null)
    expect(entryMode()).toBe(true)
    delete shellHost.editorShell
    expect(entryMode()).toBe(true)
  })
})
