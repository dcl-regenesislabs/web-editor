import { expect, it, vi } from 'vitest'
import { addInteractions, sayNotice, type PromptCandidate } from '../../runtime-modules/interactPrompt'

const input = vi.hoisted(() => ({
  frame: () => {},
  hint: (): string => '',
  notice: (): string => '',
  timestamp: 0,
  down: '',
  held: '',
  up: ''
}))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { addSystem: (run: () => void) => { input.frame = run } },
  InputAction: { IA_PRIMARY: 'primary', IA_SECONDARY: 'secondary' },
  PointerEventType: { PET_DOWN: 'down', PET_UP: 'up' },
  inputSystem: {
    getInputCommand: (button: string, event: 'down' | 'up') =>
      input[event] === button ? { timestamp: input.timestamp } : null,
    isTriggered: (button: string, event: 'down' | 'up') => input[event] === button,
    isPressed: (button: string) => input.held === button
  }
}))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => false }))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => false }))
vi.mock('../../runtime-modules/actionIcons', () => ({}))
vi.mock('../../runtime-modules/hudLayout', () => ({}))
vi.mock('../../runtime-modules/playerPositions', () => ({ localPlayerPosition: () => ({ x: 0, y: 0, z: 0 }) }))
vi.mock('../../runtime-modules/interactHint', () => ({ mountInteractHint: (read: () => string, id = 'interact-hint') => {
  if (id === 'interact-hint') input.hint = read
  else input.notice = read
} }))

it.each(['primary', 'secondary'] as const)('cancels %s work on release, lost focus and leaving range', button => {
  const run = vi.fn()
  const item: PromptCandidate = { key: 'bench', position: null, actions: [{ button, verb: 'Repair', hold: true, run }] }
  const remove = addInteractions(() => [item])
  for (const stop of ['release', 'lost', 'leave']) {
    input.timestamp++
    input.held = input.down = button
    input.frame()
    input.down = ''
    input.frame()
    if (stop === 'release') input.up = button
    if (stop === 'lost') input.held = ''
    if (stop === 'leave') remove()
    input.frame()
    input.held = input.up = ''
    input.frame()
    expect(run.mock.calls).toEqual([[true], [false]])
    run.mockClear()
  }
})

it('requires a new press to drop a load after taking control', () => {
  const run = vi.fn()
  const remove = addInteractions(() => [{
    key: 'lever', position: null,
    actions: [{ button: 'primary', verb: run.mock.calls.length ? 'Drop' : 'Take controls', run }]
  }])
  try {
    input.down = 'primary'
    input.timestamp++
    input.frame()
    input.frame()
    expect(input.hint()).toBe('[E] Drop')
    expect(run).toHaveBeenCalledTimes(1)
    input.timestamp++
    input.frame()
    expect(run).toHaveBeenCalledTimes(2)
  } finally {
    input.down = ''
    remove()
  }
})

it('shows a nearby action in the HUD without creating a world label and keeps the confirmation separate', () => {
  const item: PromptCandidate = { key: 'dial', position: { x: 0, y: 0, z: 1 },
    actions: [{ button: 'primary', verb: 'Another run', run: vi.fn() }] }
  const remove = addInteractions(() => [item])
  input.frame()
  expect(input.hint()).toBe('[E] Another run')
  sayNotice('Finished')
  expect(input.notice()).toBe('Finished')
  expect(input.hint()).toBe('[E] Another run')
  remove()
  input.frame()
  expect(input.hint()).toBe('Finished')
  expect(input.notice()).toBe('')
})
