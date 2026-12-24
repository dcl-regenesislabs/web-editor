import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { type DclEditorHost, setHost } from '../../engine/hosted'
import { mount, run } from '../../test/render'
import { simulatedPlayers } from '../../actions/simulated-players'
import { SimulatedPlayers } from './SimulatedPlayers'

const mock = vi.hoisted(() => ({
  game: true,
  write: vi.fn(async (_entity: string, _name: string, _value: unknown): Promise<void> => {})
}))
vi.mock('./use-game', () => ({ useSceneGame: () => mock.game }))
vi.mock('@scene/inspector', async (original) => ({ ...(await original<object>()), writeCustomComponent: mock.write }))

beforeEach(() => {
  mock.game = true
  mock.write.mockClear()
})
afterEach(() => run(() => {
  simulatedPlayers.count = 0
  setHost(null)
}))

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0))

it('tells the played scene how many players the creator wants, up to seven', async () => {
  const view = mount(<SimulatedPlayers />)
  expect(view.find('.eui-play-players-count')?.textContent).toBe('Just you')
  expect(view.byText('−', 'button')?.hasAttribute('disabled')).toBe(true)
  for (let i = 0; i < 9; i++) run(() => (view.byText('+', 'button') as HTMLButtonElement).click())
  await settle()
  expect(view.find('.eui-play-players-count')?.textContent).toBe('You + 7')
  expect(view.byText('+', 'button')?.hasAttribute('disabled')).toBe(true)
  expect(mock.write).toHaveBeenCalledTimes(7)
  expect(mock.write).toHaveBeenLastCalledWith('0', 'editor::SimulatedPlayers', { count: 7 })
  view.unmount()
  expect(simulatedPlayers.count).toBe(0) // the next Play starts alone
})

it('goes back to the count it had when the scene could not be told', async () => {
  mock.write.mockRejectedValueOnce(new Error('no scene'))
  const view = mount(<SimulatedPlayers />)
  run(() => (view.byText('+', 'button') as HTMLButtonElement).click())
  await act(settle)
  expect(simulatedPlayers.count).toBe(0)
  expect(view.find('.eui-play-players-count')?.textContent).toBe('Just you')
  view.unmount()
})

it('is not offered in a scene without the game module, nor in the whole editor', () => {
  mock.game = false
  const plain = mount(<SimulatedPlayers />)
  expect(plain.find('.eui-play-players')).toBeNull()
  plain.unmount()
  mock.game = true
  setHost({ version: 0, engineConsole: async () => '' } as Partial<DclEditorHost> as DclEditorHost)
  const whole = mount(<SimulatedPlayers />)
  expect(whole.find('.eui-play-players')).toBeNull()
  whole.unmount()
})
