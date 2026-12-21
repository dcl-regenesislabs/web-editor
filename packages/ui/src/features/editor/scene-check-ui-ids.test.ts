import { expect, it } from 'vitest'
import { check, context } from './scene-check-fixtures'
import { UI_ELEMENT_IDS_CHECK_ID } from './scene-check-ui-ids'

const run = check(UI_ELEMENT_IDS_CHECK_ID)
const path = 'src/scripts/hud.tsx'
const inspect = (text: string) => run(context({ scripts: { [path]: text }, written: [path, './' + path] }))

// The first repair on a HUD + modal only named the panels and press target. All three labels were still skipped.
const HUD = `import ReactEcs, { UiEntity, Label } from '@dcl/sdk/react-ecs'
const hud = () => <UiEntity uiTransform={{ width: 300 }}>
  <Label value={count()} uiTransform={{ width: 240 }} />
</UiEntity>
const modal = () => <UiEntity uiTransform={{ width: 520 }}>
  <Label value="Done" uiTransform={{ width: 480 }} />
  <UiEntity uiTransform={{ width: 260, margin: { top: 20 } }}
    onMouseDown={() => reset(true)}>
    <Label value="Reset" uiTransform={{ width: 240 }} />
  </UiEntity>
</UiEntity>`

it('groups every missing text and press target in the file before Play', () => {
  const findings = inspect(HUD)
  expect(findings).toHaveLength(1)
  expect(findings[0]).toMatchObject({
    id: UI_ELEMENT_IDS_CHECK_ID, level: 'warning', title: `${path} needs uiTransform.elementId before Play`
  })
  expect(findings[0].detail).toContain('Label L3:3, Label L6:3, UiEntity L7:3, Label L9:5.')
  expect(findings[0].detail).toContain('A parent ID does not cover child labels')
})

it('keeps the labels visible after a partial repair and clears the warning after the full repair', () => {
  const panels = HUD.replace(/<UiEntity uiTransform=\{\{/g, '<UiEntity uiTransform={{ elementId: nextPanelId(),')
  expect(inspect(panels)[0].detail).toContain('Label L3:3, Label L6:3, Label L9:5.')
  const fixed = panels.replace(/uiTransform=\{\{ width:/g, 'uiTransform={{ elementId: nextLabelId(), width:')
  expect(inspect(fixed)).toEqual([])
})

it('recognizes aliases, inline text, input, pointer filters, and controls with no transform', () => {
  const text = `import { UiEntity as Box, Button as Press, Input, Dropdown } from '@dcl/sdk/react-ecs'
const panel = <Box>
  <Box uiText={{ value: title }} />
  <Press value="Go" /><Input /><Dropdown />
  <Box onMouseUp={reset} />
  <Box uiTransform={{ pointerFilter: 'block' }} />
</Box>`
  expect(inspect(text)[0].detail).toContain('Box L3:3, Press L4:3, Input L4:23, Dropdown L4:32, Box L5:3, Box L6:3.')
})

it('skips the kit, unrelated components, comments, known IDs, spreads and uncertain transforms', () => {
  const text = `import { UiEntity, Label as Text } from '@dcl/sdk/react-ecs'
import { Label } from './other'
import { DclButton, DclText } from './runtime/dclKit'
// <Text value="unused" />
const hint = '<Text />'
const ui = <UiEntity>
  <Label />
  <DclButton id="play" /><DclText id="title"/>
  <Text uiTransform={{ elementId }} />
  <Text uiTransform={{ "elementId": id }} />
  <Text uiTransform={{ ...style, width: 300 }} />
  <Text uiTransform={{ [key]: value }} />
  <Text uiTransform={getTransform()} />
  <Text {...props} />
</UiEntity>`
  expect(inspect(text)).toEqual([])
  expect(inspect(HUD + '<')).toEqual([])
})

it('ignores unused scripts, creator folders, runtime sources and card checks', () => {
  const scripts = { [path]: HUD, 'src/scripts/runtime/view.tsx': HUD, 'custom/demo/view.tsx': HUD }
  expect(run(context({ scripts }))).toEqual([])
  expect(run(context({ scripts, written: ['src/scripts/runtime/view.tsx', 'custom/demo/view.tsx'] }))).toEqual([])
})
