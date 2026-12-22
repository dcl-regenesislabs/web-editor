import { afterEach, expect, it } from 'vitest'
import { playback } from '../../actions/playback'
import { type DclEditorHost, setHost } from '../../engine/hosted'
import { aiStore } from '../../panels/ai-store'
import { mount, run } from '../../test/render'
import { PlayStop } from './PlayStop'

afterEach(() => run(() => {
  aiStore.turnRunning = false
  playback.by = null
  setHost(null)
}))

// a v0 host is the whole editor (entry-mode.ts)
const wholeEditor = { version: 0, engineConsole: async () => '' } as Partial<DclEditorHost> as DclEditorHost

it('says nothing of the assistant outside Simple mode', () => {
  setHost(wholeEditor)
  run(() => { playback.by = 'creator'; aiStore.turnRunning = true })
  const view = mount(<PlayStop onLogs={() => {}} stop={false} />)
  expect(view.find('.eui-play-note')?.textContent).toBe('Playing — changes won’t be saved')
  view.unmount()
})

it('offers the logs only in the whole editor, and names the way out as each mode does', () => {
  const simple = mount(<PlayStop onLogs={() => {}} stop />)
  expect(simple.byText('Logs', 'button')).toBeNull()
  expect(simple.find('.eui-play-btn.stop')?.textContent).toContain('Edit')
  simple.unmount()
  setHost(wholeEditor)
  const whole = mount(<PlayStop onLogs={() => {}} stop />)
  expect(whole.byText('Logs', 'button')).not.toBeNull()
  expect(whole.find('.eui-play-btn.stop')?.textContent).toContain('Stop')
  whole.unmount()
})

it('tells the creator who plays during a turn that the assistant will stop the game', () => {
  run(() => { playback.by = 'creator' })
  const view = mount(<PlayStop onLogs={() => {}} stop={false} />)
  expect(view.find('.eui-play-note')?.textContent).toBe('Playing — changes won’t be saved')
  run(() => { aiStore.turnRunning = true })
  expect(view.find('.eui-play-note')?.textContent).toContain('it takes you back to Edit when it needs the scene')
  // its own playtest is no news to the creator
  run(() => { playback.by = 'assistant' })
  expect(view.find('.eui-play-note')?.textContent).toBe('Playing — changes won’t be saved')
  view.unmount()
})
