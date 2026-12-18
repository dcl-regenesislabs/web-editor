import { expect, it } from 'vitest'
import { UI_KIT_CHECK_ID, bareUiPieces, drawsOwnRenderer } from './scene-check-ui-kit'
import { check, context } from './scene-check-fixtures'

const run = check(UI_KIT_CHECK_ID)

const HAND_DRAWN = `import ReactEcs, { UiEntity, Label, Button as Press } from '@dcl/sdk/react-ecs'
import { addHudItem } from './runtime/hudLayout'
addHudItem('top', () => <UiEntity uiBackground={{ color: { r: 0, g: 0, b: 0, a: 0.6 } }}>
  <Label value="Score" />
  <Press value="Go" onMouseDown={() => {}} />
</UiEntity>)
`

const WITH_THE_KIT = `import ReactEcs, { UiEntity } from '@dcl/sdk/react-ecs'
import { DclModal } from './runtime/dclKit'
import { mountWindow } from './runtime/uiWindow'
// a Label would look unlike the rest: <Label value="no" />
mountWindow({ open: () => true, close: () => {}, render: () => <DclModal id="intro" title="Crystal Rush" /> })
`

it('names each bare piece a script draws and what the kit draws instead', () => {
  expect(bareUiPieces(HAND_DRAWN)).toEqual(['Button', 'Label'])
  const found = run(context({ scripts: { 'src/scripts/hud.tsx': HAND_DRAWN }, written: ['src/scripts/hud.tsx'] }))
  expect(found).toHaveLength(1)
  expect(found[0]).toMatchObject({ id: UI_KIT_CHECK_ID, level: 'warning', title: 'src/scripts/hud.tsx draws screen UI by hand' })
  expect(found[0].detail).toContain('Label → UiText from ./runtime/uiComponents')
  expect(found[0].detail).toContain('Button → DclButton from ./runtime/dclKit')
})

it('tells a script off for a UI renderer of its own', () => {
  const own = `import { ReactEcsRenderer } from '@dcl/sdk/react-ecs'\nReactEcsRenderer.setUiRenderer(() => null)\n`
  expect(drawsOwnRenderer(own)).toBe(true)
  const found = run(context({ scripts: { 'src/scripts/ui.tsx': own }, written: ['./src/scripts/ui.tsx'] }))
  expect(found[0].detail).toContain('addHudItem(slot, render) from ./runtime/hudLayout')
})

it('leaves alone the kit, comments, imports never drawn, the runtime and a creator\'s own UI', () => {
  expect(bareUiPieces(WITH_THE_KIT)).toEqual([])
  expect(bareUiPieces(`import { Label } from '@dcl/sdk/react-ecs'\nexport type L = typeof Label\n`)).toEqual([])
  const scripts = { 'src/scripts/intro.tsx': WITH_THE_KIT, 'src/scripts/runtime/hudKit.tsx': HAND_DRAWN, 'src/scripts/mine.tsx': HAND_DRAWN }
  expect(run(context({ scripts, written: ['src/scripts/intro.tsx', 'src/scripts/runtime/hudKit.tsx'] }))).toEqual([])
  // on the card, with no turn behind it
  expect(run(context({ scripts }))).toEqual([])
})
