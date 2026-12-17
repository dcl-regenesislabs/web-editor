import { describe, expect, it } from 'vitest'
import {
  ALL_CONTROLS, actionButtons, edgeIssues, keyHintIssues, layoutIssues, stateIssues, touchIssues, touchLayout, unionArea, usedActions, visibleButtons, windowIssues,
  type Canvas, type MeasuredNode, type TouchLayout
} from './mobile-rules'
import { checkedNodes } from './ui-measure'

const PHONE: Canvas = { width: 1600, height: 720, interactable: { left: 436, top: 32, right: 108, bottom: 45 } }
const rules = (nodes: MeasuredNode[], controls: TouchLayout | null = ALL_CONTROLS) => layoutIssues('hud', PHONE, nodes, controls).map((issue) => issue.rule)
const rounded = (rect: number[]) => rect.map((n) => Math.round(n))

describe('layoutIssues', () => {
  it('passes the left column where the layout draws it: the left screen edge, below the explorer buttons, above the joystick', () => {
    expect(rules([{ entity: 1, elementId: 'hud:left:0', rect: [108, 129, 340, 303], text: 'Lives 3', fontSize: 24 }])).toEqual([])
  })

  it('flags a panel under the explorer buttons row, as the Faro HUD sat', () => {
    expect(rules([{ entity: 1, elementId: 'hud:left:0', rect: [108, 52, 300, 176] }])).toEqual(['L2'])
  })

  it('keeps presses out of the left column, which is outside the interactable area, and the column on the screen', () => {
    expect(rules([{ entity: 1, elementId: 'hud:left:0', rect: [108, 129, 300, 100], pointer: ['pointer_events'] }])).toEqual(['L1', 'L2'])
    expect(rules([{ entity: 1, elementId: 'hud:left:0', rect: [40, 129, 300, 100] }])).toEqual(['L1'])
  })

  it('says a press in the left column sits where the explorer chat opens', () => {
    const issue = layoutIssues('hud', PHONE, [{ entity: 1, elementId: 'hud:left:0', rect: [108, 129, 300, 100], pointer: ['pointer_events'] }], ALL_CONTROLS)
      .find((found) => found.rule === 'L1')
    expect(issue?.detail).toContain("explorer's chat opens")
  })

  it('flags a HUD item outside the interactable area and over the action buttons', () => {
    expect(rules([{ entity: 1, elementId: 'hud:right:0', rect: [1300, 400, 340, 200] }])).toEqual(['L1', 'L8', 'L2'])
  })

  it('ignores the touch controls while a modal hides them', () => {
    expect(rules([{ entity: 1, elementId: 'card', rect: [1250, 420, 200, 200], text: 'Close', fontSize: 20 }], null)).toEqual([])
  })

  it('checks touch targets, text size and clipping', () => {
    expect(rules([
      { entity: 1, elementId: 'ok', rect: [700, 300, 120, 40], pointer: ['pointer_events'] },
      { entity: 2, elementId: 'tiny', rect: [700, 400, 120, 30], text: 'hint', fontSize: 12 },
      { entity: 3, elementId: 'letter', rect: [700, 450, 120, 30], text: 'long letter', fontSize: 20, clipped: true }
    ])).toEqual(['L3', 'L4', 'L4'])
  })

  it('reads text size in the canvas units react-ecs wrote it in, so the smallest allowed size passes on a narrower canvas', () => {
    const laptop: Canvas = { width: 1512, height: 680, interactable: { left: 412, top: 30, right: 102, bottom: 42 } }
    const sizes = (fontSize: number) => layoutIssues('hud', laptop, [{ entity: 1, elementId: 'label', rect: [700, 300, 200, 30], text: 'ROUND 1', fontSize }], null)
    expect(sizes(18)).toEqual([])
    expect(sizes(17).map((issue) => issue.detail)).toEqual(['text size 18, under 20 (uiSizes(...).small)'])
  })

  it('flags a pressable covered by a later pressable that is not its child', () => {
    expect(rules([
      { entity: 1, parent: 0, elementId: 'under', order: 1, rect: [700, 300, 100, 80], pointer: ['pointer_events'] },
      { entity: 2, parent: 0, elementId: 'over', order: 2, rect: [720, 310, 100, 80], pointer: ['pointer_events'] },
      { entity: 3, parent: 2, elementId: 'label', order: 3, rect: [730, 320, 80, 80], pointer: ['pointer_events'] }
    ])).toEqual(['L5', 'L5'])
  })

  it('flags two HUD items that overlap, and skips the layout markers', () => {
    expect(rules([
      { entity: 1, elementId: 'hud:top:0', rect: [800, 52, 300, 100] },
      { entity: 2, elementId: 'hud:right:0', rect: [1050, 52, 300, 100] },
      { entity: 3, elementId: 'hud:modals:2', rect: [0, 0, 1, 1] }
    ])).toEqual(['H1'])
  })
})

describe('the phone size floors', () => {
  it('fails a press under 80 and text under 20, the phone floors of uiSizes', () => {
    expect(rules([
      { entity: 1, elementId: 'buy', rect: [700, 300, 200, 80], pointer: ['pointer_events'] },
      { entity: 2, elementId: 'sell', rect: [700, 400, 200, 64], pointer: ['pointer_events'] },
      { entity: 3, elementId: 'price', rect: [950, 300, 200, 30], text: '12 coins', fontSize: 20 },
      { entity: 4, elementId: 'fine', rect: [950, 400, 200, 30], text: 'fine print', fontSize: 18 }
    ], null)).toEqual(['L3', 'L4'])
  })

  it('measures a press in the scene units on a smaller preview canvas', () => {
    const preview: Canvas = { width: 1460, height: 657, interactable: { left: 398, top: 29, right: 99, bottom: 41 } }
    const button = (height: number): MeasuredNode => ({ entity: 1, elementId: 'ok', rect: [700, 300, 200, height], pointer: ['pointer_events'] })
    expect(layoutIssues('modal 0', preview, [button(73)], null)).toEqual([])
    const small = layoutIssues('modal 0', preview, [button(60)], null)
    expect(small.map((issue) => issue.rule)).toEqual(['L3'])
    expect(small[0].detail).toContain('219x66')
  })

  it('allows pixel rounding of an 80-unit target, while rejecting the next smaller pixel size', () => {
    const preview: Canvas = { width: 1512, height: 680, interactable: { left: 412, top: 30, right: 102, bottom: 43 } }
    const button = (height: number): MeasuredNode => ({ entity: 1, elementId: 'restart', rect: [1229, 174, 162, height], pointer: ['pointer_events'] })
    expect(layoutIssues('hud', preview, [button(75)], null)).toEqual([])
    expect(layoutIssues('hud', preview, [button(74)], null).map(issue => issue.rule)).toEqual(['L3'])
    expect(rules([{ ...button(79), rect: [700, 300, 172, 79] }], null)).toEqual(['L3'])
  })
})

describe('windows', () => {
  it('fails a modal still drawn while the game plays with every window closed', () => {
    const issues = layoutIssues('hud', PHONE, [{ entity: 9, elementId: 'hud:modal:0', rect: [0, 0, 1600, 720], pointer: ['pointer_filter'] }], { visible: [], joystick: true })
    expect(issues.map((issue) => issue.rule)).toEqual(['W1-window-open'])
    expect(issues[0].detail).toContain('open()')
  })

  it('fails a custom layer that takes presses over most of the screen during play', () => {
    const backdrop: MeasuredNode = { entity: 3, elementId: 'shop-backdrop', rect: [436, 32, 1056, 643], pointer: ['pointer_filter'] }
    expect(windowIssues('hud', PHONE, [backdrop]).map((issue) => issue.rule)).toEqual(['W1-window-open'])
    expect(windowIssues('hud', PHONE, [{ ...backdrop, pointer: undefined }])).toEqual([])
  })

  it('lets an open window fill the interactable area and dim the whole screen', () => {
    expect(rules([
      { entity: 9, elementId: 'hud:modal:0', rect: [0, 0, 1600, 720], pointer: ['pointer_filter'] },
      { entity: 10, parent: 9, elementId: 'shop', rect: [436, 32, 1056, 643], pointer: ['pointer_filter'] },
      { entity: 11, parent: 10, elementId: 'shop-choice-0', rect: [448, 124, 512, 96], pointer: ['pointer_events'] },
      { entity: 12, parent: 10, elementId: 'shop-title', rect: [448, 44, 900, 80], text: 'Shop', fontSize: 32 }
    ], null)).toEqual([])
  })
})

describe("the kit's window", () => {
  // UiWindow with a close button, a paragraph and two actions (runtime-modules/uiWindow.tsx) as the engine reports it
  // open on a phone: only nodes with an elementId are measured, so the header row, the body, the actions row and each
  // action's wrapper arrive with no layout. The ids are the ones the kit's components carry
  const laid = (x: number, y: number, width: number, height: number, drawOrder: number) => ({ rect: { x, y, width, height }, drawOrder, visible: true })
  const button = (parent: number, elementId: string, feedback: unknown) => ({ UiTransform: { parent, elementId, pointerFilter: 1 }, PointerEvents: { pointerEvents: [] }, UiLayoutFeedback: feedback })
  const text = (parent: number, elementId: string, value: string, feedback: unknown) => ({ UiTransform: { parent, elementId }, UiText: { value, fontSize: 24 }, UiLayoutFeedback: feedback })
  const kitWindow = (secondAction = laid(972, 563, 504, 96, 9)) => ({
    '0': {},
    '598': { UiTransform: { parent: 0 } },
    '599': { UiTransform: { parent: 598, elementId: 'hud:modal:0', pointerFilter: 1 }, UiLayoutFeedback: laid(0, 0, 1600, 720, 1) },
    '600': { UiTransform: { parent: 599 } },
    '601': { UiTransform: { parent: 600, elementId: 'welcome', pointerFilter: 1 }, UiLayoutFeedback: laid(436, 32, 1056, 643, 2) },
    '602': { UiTransform: { parent: 601 } },
    '603': { UiTransform: { parent: 602, elementId: 'welcome-title' }, UiText: { value: 'Welcome', fontSize: 32 }, UiLayoutFeedback: laid(452, 48, 944, 80, 3) },
    '604': button(602, 'welcome-close', laid(1396, 48, 80, 80, 4)),
    '605': text(604, 'welcome-close-label', 'X', laid(1396, 74, 80, 28, 5)),
    '606': { UiTransform: { parent: 601 } },
    '607': text(606, 'window-text', 'Serve soup before the clock runs out.', laid(452, 136, 1024, 32, 6)),
    '608': { UiTransform: { parent: 606 } },
    '609': { UiTransform: { parent: 608 } },
    '610': button(609, 'welcome-action-0', laid(452, 563, 504, 96, 7)),
    '611': text(610, 'welcome-action-0-label', 'How to play', laid(452, 597, 504, 28, 8)),
    '612': { UiTransform: { parent: 608 } },
    '613': button(612, 'welcome-action-1', secondAction),
    '614': text(613, 'welcome-action-1-label', 'Start', laid(972, 597, 504, 28, 10))
  })
  const issues = (snapshot: Record<string, Record<string, unknown>>, state = 'modal 0', controls: TouchLayout | null = null) =>
    stateIssues(state, PHONE, checkedNodes(snapshot), controls).map((issue) => `${issue.rule}${issue.node === undefined ? '' : ` ${issue.node}`}: ${issue.detail}`)

  it('passes every rule of a window state: its buttons are inside the panel, not over it, and its texts are measured', () => {
    expect(issues(kitWindow())).toEqual([])
  })

  it('allows a modal to cover a HUD action but still catches an action drawn over a modal', () => {
    const under = {
      ...kitWindow(),
      '581': { UiTransform: { elementId: 'hud:right:0' }, UiLayoutFeedback: laid(1120, 200, 180, 96, 0) },
      '582': button(581, 'restart', laid(1120, 200, 180, 96, 0))
    }
    expect(issues(under)).toEqual([])
    const over = { ...under, '582': button(581, 'restart', laid(1120, 200, 180, 96, 11)) }
    expect(issues(over)).toContain('L5 welcome: covered by restart, which also takes presses')
  })

  it('lets the open window cover a HUD button, which it blocks while open', () => {
    const hud = {
      '590': { UiTransform: { parent: 0, elementId: 'hud:right:0' }, UiLayoutFeedback: laid(1300, 100, 140, 96, 0) },
      '591': button(590, 'hud-restart', laid(1300, 100, 140, 96, 0))
    }
    expect(issues({ ...kitWindow(), ...hud })).toEqual([])
    // a window with no close lets presses through, and a button outside the HUD is no HUD button
    const open = kitWindow()
    const passing = { ...open, '599': { ...open['599'], UiTransform: { parent: 598, elementId: 'hud:modal:0' } } }
    expect(issues({ ...passing, ...hud }).filter((issue) => issue.startsWith('L5 hud-restart'))).toHaveLength(2)
    const loose = { '591': button(0, 'hud-restart', laid(1300, 100, 140, 96, 0)) }
    expect(issues({ ...kitWindow(), ...loose }).filter((issue) => issue.startsWith('L5 hud-restart'))).toHaveLength(2)
  })

  it('still flags two of its buttons that overlap each other', () => {
    expect(issues(kitWindow(laid(900, 563, 576, 96, 9)))).toEqual(['L5 welcome-action-0: covered by welcome-action-1, which also takes presses'])
  })

  it('still reports a text the scene drew in it with no elementId, which the engine does not measure', () => {
    const found = issues({ ...kitWindow(), '615': { UiTransform: { parent: 606 }, UiText: { value: 'Best shift: 0', fontSize: 24 } } })
    expect(found).toHaveLength(1)
    expect(found[0]).toContain('U1: 1 UI nodes with text or presses were not measured')
    expect(found[0]).toContain('"Best shift: 0"')
  })

  // Pickup Item and Work Station read E and F through runtime/interactPrompt and declare them there
  // (declareInteractButtons), so the scene's own code names no InputAction; hudLayout hides the buttons nobody declared
  it('passes the play state of a game whose buttons its prefabs declared, with the interaction hint on screen', () => {
    const touch = { touchInputs: [0, 1, 2, 8, 10, 11, 12, 13].map((inputAction) => ({ inputAction, hide: ![1, 2, 8].includes(inputAction) })), mainAction: 1, hideJoystick: false }
    const playing = {
      '0': { TouchScreenControls: touch },
      '598': { UiTransform: { parent: 0 } },
      '599': { UiTransform: { parent: 598, elementId: 'hud:modals:1' }, UiLayoutFeedback: laid(436, 32, 1, 1, 1) },
      '600': { UiTransform: { parent: 598, elementId: 'hud:bottom:0' }, UiLayoutFeedback: laid(744, 591, 440, 64, 2) },
      '601': { UiTransform: { parent: 600, elementId: 'interact-hint' }, UiLayoutFeedback: laid(744, 591, 440, 64, 3) },
      '602': { UiTransform: { parent: 601, elementId: 'interact-hint-text' }, UiText: { value: 'New order: Salad', fontSize: 20 }, UiLayoutFeedback: laid(764, 599, 400, 48, 4) }
    }
    const sources: Array<[string, string]> = [['src/scripts/PickupItem.ts', "import { declareInteractButtons } from './runtime/interactPrompt'\ndeclareInteractButtons(this.throwable ? 'throw' : undefined)"]]
    expect([...issues(playing, 'hud', touchLayout(touch)), ...touchIssues(usedActions(sources), visibleButtons(touch)).map((issue) => `${issue.rule}: ${issue.detail}`)]).toEqual([])
  })
})

describe('the phone controls', () => {
  it('places the action buttons as the mobile client does: the large corner button, an arc, and "+" past five', () => {
    const all = actionButtons(ALL_CONTROLS)
    expect(all.map((button) => button.id)).toEqual(['large jump button', 'pointer button', 'E button', 'F button', '"+" button'])
    expect(rounded(all[0].rect)).toEqual([1336, 519, 156, 156])
    expect(rounded(all[1].rect)).toEqual([1211, 595, 80, 80])
    expect(rounded(all[4].rect)).toEqual([1412, 394, 80, 80])
    expect(actionButtons({ visible: [], joystick: true })).toEqual([])
  })

  it('puts the main action in the large button and a lone second button mid-arc', () => {
    const two = actionButtons({ visible: ['IA_PRIMARY', 'IA_SECONDARY'], main: 'IA_SECONDARY', joystick: true })
    expect(two.map((button) => button.id)).toEqual(['large F button', 'E button'])
    expect(rounded(two[1].rect)).toEqual([1256, 439, 80, 80])
  })

  it('counts only the buttons the scene left visible for L2', () => {
    const score: MeasuredNode = { entity: 1, elementId: 'score', rect: [1400, 394, 90, 100], text: 'Score 12', fontSize: 24 }
    const issues = layoutIssues('hud', PHONE, [score], ALL_CONTROLS)
    expect(issues.map((issue) => issue.rule)).toEqual(['L2'])
    expect(issues[0].detail).toContain('"+" button')
    expect(rules([score], { visible: ['IA_PRIMARY', 'IA_SECONDARY'], joystick: true })).toEqual([])
  })

  it('tells a HUD item on the action buttons where the HUD has to end', () => {
    const orders: MeasuredNode = { entity: 1, elementId: 'hud:right:0', rect: [1172, 52, 300, 416] }
    const issues = layoutIssues('hud', PHONE, [orders], { visible: ['IA_PRIMARY', 'IA_SECONDARY', 'IA_JUMP'], main: 'IA_PRIMARY', joystick: true })
    expect(issues.map((issue) => issue.rule)).toEqual(['L2'])
    expect(issues[0].detail).toContain('end it above y=439')
    expect(issues[0].detail).toContain("hudSpace('right')")
  })

  it('drops the joystick and its touch zone when the scene hides the joystick', () => {
    const pad: MeasuredNode = { entity: 1, elementId: 'pad', rect: [450, 500, 100, 80], pointer: ['pointer_events'] }
    expect(rules([pad], { visible: [], joystick: true })).toEqual(['L2'])
    expect(rules([pad], { visible: [], joystick: false })).toEqual([])
  })

  it('reads the controls from TouchScreenControls', () => {
    expect(touchLayout({ touchInputs: [{ inputAction: 8, hide: true }], mainAction: 1, hideJoystick: true }))
      .toEqual({ visible: ['IA_POINTER', 'IA_PRIMARY', 'IA_SECONDARY', 'IA_ACTION_3', 'IA_ACTION_4', 'IA_ACTION_5', 'IA_ACTION_6'], main: 'IA_PRIMARY', joystick: false })
    expect(touchLayout(undefined)).toEqual({ visible: visibleButtons(undefined), joystick: true })
  })
})

describe('HUD coverage', () => {
  const none: TouchLayout = { visible: [], joystick: true }

  it('measures the union of rects, overlaps once', () => {
    expect(unionArea([[0, 0, 10, 10], [5, 5, 10, 10], [100, 100, 0, 50]])).toBe(175)
  })

  it('passes a compact HUD clear of the centre', () => {
    expect(rules([
      { entity: 1, elementId: 'hud:left:0', rect: [108, 129, 300, 100] },
      { entity: 2, elementId: 'hud:right:0', rect: [1172, 52, 300, 120] },
      { entity: 3, elementId: 'hud:top:0', rect: [800, 52, 300, 80] }
    ], none)).toEqual([])
  })

  it('fails a HUD over a quarter of the screen and names what to shrink', () => {
    const issues = layoutIssues('hud', PHONE, [
      { entity: 1, elementId: 'hud:right:0', rect: [1132, 52, 340, 600] },
      { entity: 2, elementId: 'hud:top:0', rect: [750, 52, 370, 188] },
      { entity: 3, elementId: 'hud:bottom:0', rect: [580, 560, 440, 100] }
    ], none)
    expect(issues.map((issue) => issue.rule)).toEqual(['H2-coverage'])
    expect(issues[0].detail).toContain('covers 28% of the phone screen')
    expect(issues[0].detail).toMatch(/Shrink hud:right:0 to 340x\d+ or less/)
  })

  it('fails a score box over the screen centre, and says how to clear it', () => {
    const issues = layoutIssues('hud', PHONE, [{ entity: 1, elementId: 'hud:top:0', rect: [630, 52, 340, 420] }], none)
    expect(issues.map((issue) => issue.rule)).toEqual(['H3-centre'])
    expect(issues[0].detail).toContain('at most 340x188')
  })

  it('lets a status panel clip the centre edge, and a dialog cover the screen', () => {
    expect(rules([{ entity: 1, elementId: 'hud:top:0', rect: [630, 52, 340, 240] }], none)).toEqual([])
    expect(rules([{ entity: 1, elementId: 'hud:top:0', rect: [436, 32, 1056, 643] }], null)).toEqual([])
  })
})

describe('HUD at the edges', () => {
  const none: TouchLayout = { visible: [], joystick: true }

  it('warns about a left column drawn inside the interactable area, beside the top centre', () => {
    const issues = layoutIssues('hud', PHONE, [{ entity: 1, elementId: 'hud:left:0', rect: [456, 132, 300, 100] }], none)
    expect(issues.map((issue) => issue.rule)).toEqual(['H5-edge'])
    expect(issues[0].detail).toContain('[456, 132, 300, 100]')
    expect(issues[0].detail).toContain('out of date')
  })

  it('passes every slot at its edge, a column whose later cards sit lower, and a scaled canvas', () => {
    expect(rules([
      { entity: 1, elementId: 'hud:left:0', rect: [108, 129, 300, 80] },
      { entity: 2, elementId: 'hud:top:0', rect: [630, 52, 340, 60] },
      { entity: 3, elementId: 'hud:top:1', rect: [630, 124, 340, 60] },
      { entity: 4, elementId: 'hud:right:0', rect: [1172, 52, 300, 120] },
      { entity: 5, elementId: 'hud:bottom:0', rect: [580, 595, 440, 60] }
    ], none)).toEqual([])
    const preview: Canvas = { width: 1460, height: 657, interactable: { left: 398, top: 29, right: 99, bottom: 41 } }
    expect(edgeIssues('hud', preview, [{ entity: 1, elementId: 'hud:left:0', rect: [99, 118, 274, 90] }])).toEqual([])
    expect(edgeIssues('hud', preview, [{ entity: 1, elementId: 'hud:left:0', rect: [416, 120, 274, 90] }]).map((issue) => issue.rule)).toEqual(['H5-edge'])
  })

  it('leaves windows alone: they are meant to sit in the middle', () => {
    expect(rules([{ entity: 1, elementId: 'shop', rect: [600, 200, 400, 300] }], none)).toEqual([])
  })
})

describe('keyHintIssues', () => {
  const keyed = (text: string) => keyHintIssues('hud', [{ entity: 1, elementId: 'hud-help', rect: [700, 300, 300, 40], text, fontSize: 18 }])
  const flagged = (text: string) => keyed(text).map((issue) => issue.rule)

  it('flags hints that name E and F on a phone', () => {
    expect(flagged('E / tocar: usar estación')).toEqual(['C3-key-letter'])
    expect(flagged('E: Coger tomate / F: Cortar')).toEqual(['C3-key-letter'])
    expect(keyed('E / tocar: usar estación')[0].detail).toContain('isMobile()')
  })

  it.each([
    '[E] Usar', '(F) cortar', 'Press E to open', 'Pulsa E para cocinar', 'presioná F', 'Hold F to charge', 'tecla 2: arma',
    'Press 3', 'Press 1 to heal', '[1] Espada', 'E to talk', 'E/F: tomar o soltar', 'Mesa — E: dejar', 'PRESS E TO START', 'pulsa e intenta, luego pulsa E'
  ])('flags "%s"', (text) => {
    expect(flagged(text)).toEqual(['C3-key-letter'])
  })

  it.each([
    'Tocá la estación', 'Equipo', 'E-mail', 'Escape', 'F1 race', 'Vitamina E', 'Round 1: go', 'Score 1 / 4', 'Lives (3)',
    'Press 3 buttons', 'presiona e intenta', 'padres E hijos', 'CAFE: abierto', 'Tomate x2', 'Level 4'
  ])('passes "%s"', (text) => {
    expect(flagged(text)).toEqual([])
  })
})

describe('touch buttons', () => {
  it('reads the actions the scene code uses, not the runtime modules', () => {
    expect(usedActions([
      ['src/scripts/Lantern.ts', 'inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)'],
      ['src/scripts/Mirror.ts', 'button: InputAction2.IA_PRIMARY, and InputAction.IA_FORWARD'],
      ['src/scripts/runtime/game.ts', 'InputAction.IA_ACTION_3'],
      ['assets/notes.md', 'InputAction.IA_ACTION_4']
    ])).toEqual(['IA_PRIMARY', 'IA_SECONDARY'])
  })

  it('treats every button as shown unless TouchScreenControls hides it', () => {
    expect(visibleButtons(undefined)).toHaveLength(8)
    expect(visibleButtons({ touchInputs: [{ inputAction: 10, hide: true }, { inputAction: 'IA_ACTION_4', hide: true }, { inputAction: 1, hide: false }] }))
      .toEqual(['IA_POINTER', 'IA_PRIMARY', 'IA_SECONDARY', 'IA_JUMP', 'IA_ACTION_5', 'IA_ACTION_6'])
  })

  it('reports the Faro case: E and F used, 1–4 left on screen', () => {
    const issues = touchIssues(['IA_PRIMARY', 'IA_SECONDARY'], visibleButtons(undefined))
    expect(issues.map((issue) => issue.rule)).toEqual(['C2'])
    expect(issues[0].detail).toContain('IA_ACTION_3, IA_ACTION_4, IA_ACTION_5, IA_ACTION_6')
  })

  it('reports an action the code reads whose button is hidden', () => {
    expect(touchIssues(['IA_PRIMARY'], ['IA_JUMP']).map((issue) => issue.rule)).toEqual(['C1'])
  })
})

it('identifies horizontal loss in the containing column rather than suggesting taller labels', () => {
  const canvas = { width: 1440, height: 648, interactable: { left: 392.4, top: 28.8, right: 97.2, bottom: 40.5 } }
  const measured = checkedNodes({
    '528': { UiTransform: { elementId: 'hud:right:0' }, UiLayoutFeedback: { visible: true, rect: { x: 1018, y: 47, width: 306, height: 99 } } },
    '527': { UiTransform: { parent: 528 } },
    '525': { UiTransform: { parent: 527, elementId: 'counter' }, UiText: { value: 'Voices 5/5', fontSize: 21 },
      UiLayoutFeedback: { visible: true, rect: { x: 953, y: 54, width: 360, height: 36 }, visibleRect: { x: 1018, y: 54, width: 295, height: 36 } } }
  })
  const issue = layoutIssues('hud', canvas, measured.nodes, null, measured.parents).find(r => r.rule === 'L4')
  expect(issue?.detail).toContain('left')
  expect(issue?.detail).toContain('HUD_COLUMN_WIDTH')
  expect(issue?.detail).toContain('295')
})
