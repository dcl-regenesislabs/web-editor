import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { entryMode } from '../features/editor/entry-mode'
import { confirmVoices } from './sound-requests'

vi.mock('../assets', () => ({}))
vi.mock('../engine/datalayer', () => ({}))
vi.mock('../engine/hosted', () => ({ EDITOR_UI_HOST_ID: 'editor-ui-host', getHost: () => ({ container: document.body }) }))
vi.mock('../features/editor/entry-mode', () => ({ entryMode: vi.fn(() => true) }))

const voice = { speaker: 'Edda', description: 'Buzzy alto', reason: 'A mechanical bird needs a higher pitch.', scriptHint: 'Look <up>!' }
let controller: AbortController
let host: HTMLElement
let editor: HTMLElement

beforeEach(() => {
  controller = new AbortController()
  host = document.body.appendChild(document.createElement('div'))
  host.id = 'editor-ui-host'
  editor = host.attachShadow({ mode: 'open' }).appendChild(document.createElement('div'))
  editor.className = 'eui-root'
})

afterEach(() => {
  act(() => controller.abort())
  host.remove()
})

function ask(voices = [voice]) {
  let answer!: Promise<{ approved: boolean }>
  act(() => { answer = confirmVoices({ voices }, controller.signal) })
  return answer
}

it('asks once for the whole cast and approves only that request', async () => {
  const both = [voice, { ...voice, speaker: 'Cato', description: 'Wheezy bass', scriptHint: 'Look down.' }]
  const answer = ask(both)
  const dialog = editor.querySelector('[role=dialog]')!
  expect(dialog.textContent).toContain('2 voices')
  expect(dialog.textContent).toContain('privately')
  expect(dialog.textContent).toContain('can’t delete')
  for (const role of both) for (const text of Object.values(role)) expect(dialog.textContent).toContain(text)
  expect(dialog.querySelector('up')).toBeNull()
  act(() => editor.querySelector<HTMLButtonElement>('button.primary')!.click())
  expect(await answer).toEqual({ approved: true })
  expect(editor.childElementCount).toBe(0)
  const again = ask(both)
  act(() => editor.querySelector('button')!.click())
  expect(await again).toEqual({ approved: false })
})

it('declines and closes the prompt on Escape or cancellation', async () => {
  const escaped = ask()
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
  expect(await escaped).toEqual({ approved: false })
  const pending = ask()
  act(() => controller.abort())
  expect(await pending).toEqual({ approved: false })
  expect(editor.childElementCount).toBe(0)
  await expect(ask()).rejects.toThrow()
})

it('keeps Advanced unchanged and rejects malformed or oversized designs before asking', async () => {
  vi.mocked(entryMode).mockReturnValueOnce(false)
  expect(await ask()).toEqual({ approved: false })
  for (const voices of [undefined, [], [null], [voice, { ...voice, speaker: ' EDDA ' }], Array(11).fill(voice),
    [{ ...voice, reason: '  ' }], [{ ...voice, scriptHint: 's'.repeat(501) }], [{ ...voice, description: '\u202eoutside' }]]) {
    await expect(confirmVoices({ voices }, controller.signal)).rejects.toThrow()
  }
  expect(editor.childElementCount).toBe(0)
})
