import { expect, it, vi } from 'vitest'
import { addInteractions, type PromptCandidate } from '../../runtime-modules/interactPrompt'

const input = vi.hoisted(() => ({
  frame: () => {},
  down: '',
  held: '',
  up: ''
}))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { addSystem: (run: () => void) => { input.frame = run } },
  InputAction: { IA_PRIMARY: 'primary', IA_SECONDARY: 'secondary' },
  PointerEventType: { PET_DOWN: 'down', PET_UP: 'up' },
  inputSystem: {
    isTriggered: (button: string, event: 'down' | 'up') => input[event] === button,
    isPressed: (button: string) => input.held === button
  }
}))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => false }))
vi.mock('../../runtime-modules/actionIcons', () => ({}))
vi.mock('../../runtime-modules/hudLayout', () => ({}))
vi.mock('../../runtime-modules/playerPositions', () => ({ localPlayerPosition: () => null }))
vi.mock('../../runtime-modules/interactHint', () => ({ mountInteractHint: () => {} }))

it.each(['primary', 'secondary'] as const)('cancels %s work on release, lost focus and leaving range', button => {
  const run = vi.fn()
  const item: PromptCandidate = { key: 'bench', position: null, actions: [{ button, verb: 'Repair', hold: true, run }] }
  const remove = addInteractions(() => [item])
  for (const stop of ['release', 'lost', 'leave']) {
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
