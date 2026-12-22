import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOWNLOADING_SCENE, type EditorShell, type HostState, type ServersReady } from '@dcl-editor/contract'
import { state } from '@scene/state'
import { notify } from '@scene/reactive'
import { type DclEditorHost, setHost } from '../../engine/hosted'
import { mount, run, type Mounted } from '../../test/render'
import { applyBuildEvent } from './scene-health'
import { SceneLoader } from './SceneLoader'

const boot = vi.hoisted(() => ({ phase: 'waiting-engine', live: false, settling: false }))
vi.mock('../../boot/boot', async (real) => ({
  ...(await real<object>()), getBootPhase: () => boot.phase, isViewportReady: () => boot.live, isSettling: () => boot.settling
}))
vi.mock('./Editor', () => ({ Editor: () => <div className="the-editor" /> }))

const servers: ServersReady = { realm: 'http://x/preview/1', systemScene: '', position: '0,0', spawn: '', spawnPoints: '[]' }
let ready: (info: ServersReady) => void = () => {}
let failed: (message: string) => void = () => {}
let log: (line: string) => void = () => {}
const openProject = vi.fn(async () => {})
let ui: Mounted | null = null

const host = (version: 0 | 1): void => setHost({ version, engineConsole: async () => '' } as Partial<DclEditorHost> as DclEditorHost)
const screen = (): HTMLElement | null => ui?.find('.eui-opening') ?? null
const set = (next: Partial<typeof boot>): void => run(() => {
  Object.assign(boot, next)
  notify()
})
const pass = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}
async function open(thumbnail: string | null = null): Promise<void> {
  Object.defineProperty(window, 'editorShell', { configurable: true, value: {
    getState: async () => ({ logs: [`${DOWNLOADING_SCENE} 3/3`, 'Building the scene…'], projects: [{ path: 'p1', title: 'Moon Race', thumbnail }] }) as Partial<HostState> as HostState,
    onStackLog: (cb) => { log = cb },
    onServersReady: (cb) => { ready = cb },
    onServersError: (cb) => { failed = cb },
    openProject
  } as Partial<EditorShell> })
  ui = mount(<SceneLoader project="p1" />)
  await pass(0)
}

beforeEach(() => {
  vi.useFakeTimers()
  host(1)
  Object.assign(boot, { phase: 'waiting-engine', live: false, settling: false })
  run(() => {
    state.status = 'logging-in'
    state.frozen = false
  })
})
afterEach(() => {
  ui?.unmount()
  ui = null
  applyBuildEvent({ type: 'sessionStarted' })
  setHost(null)
  delete window.editorShell
  openProject.mockClear()
  vi.useRealTimers()
})

describe('Simple mode\'s loading screen', () => {
  it('is one screen from the open until the camera is on the avatar, then leaves for good', async () => {
    await open('data:image/png;base64,AA==')
    const first = screen()
    expect(first?.textContent).toBe('Moon RaceGetting your scene ready')
    expect(first?.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,AA==')
    run(() => ready(servers))
    set({ live: true })
    expect(ui?.find('.the-editor')).not.toBeNull()
    expect(screen()).toBe(first)
    expect(first?.textContent).toBe('Moon RaceGetting your scene ready')

    run(() => (state.frozen = true))
    set({ phase: 'ready', settling: true })
    await pass(1_000)
    expect(first?.className).toBe('eui-opening')
    set({ settling: false })
    await pass(350)
    expect(first?.className).toBe('eui-opening leaving')
    await pass(300)
    expect(screen()).toBeNull()

    set({ phase: 'waiting-scene' })
    await pass(5_000)
    expect(screen()).toBeNull()
  })

  it('does not hold back for long a scene that draws and is slow to attach', async () => {
    await open()
    run(() => ready(servers))
    await pass(4_000)
    expect(screen()?.className).toBe('eui-opening')
    set({ live: true })
    await pass(3_000)
    expect(screen()?.className).toBe('eui-opening leaving')
  })

  it('counts a download, and only the one going on now', async () => {
    await open()
    expect(screen()?.textContent).not.toContain(DOWNLOADING_SCENE)
    run(() => log(`${DOWNLOADING_SCENE} 1/9`))
    expect(screen()?.textContent).toContain(`${DOWNLOADING_SCENE} 1/9`)
    run(() => log('Building the scene…'))
    expect(screen()?.textContent).not.toContain(DOWNLOADING_SCENE)
  })

  it('offers the ways out once it takes long, and never the logs', async () => {
    await open()
    expect(screen()?.querySelector('button')).toBeNull()
    await pass(10_000)
    expect(screen()?.textContent).toContain('This is taking longer than usual')
    expect(ui?.byText('Back to scenes', 'button')).not.toBeNull()
    expect(ui?.find('pre')).toBeNull()
    ui?.click(ui.byText('Try again', 'button'))
    expect(openProject).toHaveBeenCalledWith('p1')
  })

  it('gives its place to an error, and takes it back when the scene builds again', async () => {
    await open()
    run(() => ready(servers))
    run(() => applyBuildEvent({ type: 'failed', message: 'src/index.ts:1:1: ERROR: x' }))
    expect(screen()).toBeNull()
    run(() => applyBuildEvent({ type: 'bundleSaved' }))
    expect(screen()).not.toBeNull()
    run(() => (state.status = 'error'))
    expect(screen()).toBeNull()
  })

  it('leaves a first build that failed to its own screen', async () => {
    await open()
    run(() => failed('The build failed'))
    expect(screen()).toBeNull()
    expect(ui?.text()).toContain('Failed to start the scene')
  })

  it('leaves the whole editor its own', async () => {
    host(0)
    await open()
    expect(screen()).toBeNull()
    expect(ui?.text()).toContain('Starting Moon Race…')
  })
})
