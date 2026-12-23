import { afterEach, expect, it, vi } from 'vitest'
import type { EditorShell, LiveSceneInfo, SceneSettings } from '@dcl-editor/contract'
import { state } from '@scene/state'
import { mount, run, type Mounted } from '../../test/render'
import { SceneSettingsModal } from './SceneSettingsModal'

const opened: SceneSettings = {
  title: 'My Scene', description: '', thumbnailPath: null, thumbnail: null, contactName: '', contactEmail: '',
  parcels: ['0,0'], base: '0,0', spawnPoints: [{ name: 'Start', default: true, position: { x: 8, y: 0, z: 8 } }]
}
const saveSceneSettings = vi.fn(async (_dir: string, _settings: SceneSettings, _loaded?: SceneSettings): Promise<string | null> => null)
const onSaved = vi.fn()
let ui: Mounted | null = null

async function open(): Promise<Mounted> {
  Object.defineProperty(window, 'editorShell', { configurable: true, value: { sceneSettings: async () => opened, saveSceneSettings } as Partial<EditorShell> })
  run(() => { state.scene = { title: 'My Scene' } as Partial<LiveSceneInfo> as LiveSceneInfo })
  ui = mount(<SceneSettingsModal dir="p1" onClose={() => {}} onSaved={onSaved} />)
  await ui.settle()
  return ui
}
function field(dialog: Mounted, label: string): Element | null {
  const next = dialog.byText(label, 'label')?.nextElementSibling ?? null
  return next === null || next.matches('input') ? next : next.querySelector('input')
}

afterEach(() => {
  ui?.unmount()
  ui = null
  vi.clearAllMocks()
  run(() => { state.scene = undefined })
})

it('saves with the settings it opened with, so the shell writes only what the creator changed', async () => {
  const dialog = await open()
  // the assistant renames the scene while the dialog is open: the top bar already shows its name
  run(() => { state.scene = { ...state.scene!, title: 'Coin Rush' } })
  dialog.type(field(dialog, 'Contact name'), 'Ana')
  dialog.click(dialog.byText('Save', 'button'))
  await dialog.settle()
  expect(saveSceneSettings).toHaveBeenCalledWith('p1', { ...opened, contactName: 'Ana' }, opened)
  expect(state.scene?.title).toBe('Coin Rush')
  expect(onSaved).toHaveBeenCalledWith(false)
})

it('shows a name the creator typed at once, and asks for a relaunch when they changed the layout', async () => {
  const dialog = await open()
  dialog.type(field(dialog, 'Name'), 'Coin Dash')
  dialog.type(dialog.find('.eui-ss-spawn input'), 'Gate')
  dialog.click(dialog.byText('Save', 'button'))
  await dialog.settle()
  expect(state.scene?.title).toBe('Coin Dash')
  expect(onSaved).toHaveBeenCalledWith(true)
})
