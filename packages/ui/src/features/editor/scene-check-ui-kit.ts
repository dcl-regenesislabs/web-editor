// Screen UI the assistant drew by hand. The editor ships a UI kit (./runtime/dclKit, hudKit, uiComponents, uiWindow)
// whose pieces share one look, follow a placed UI Theme and move on their own; text, buttons and fields drawn from
// React-ECS's bare Label, Button, Input and Dropdown, text set with a uiText prop, or a UI renderer of the script's
// own, look unlike the rest and sit outside the shared layout. The guide says so, and a turn still did it, so a build
// tells it. Only scripts the assistant touched this turn or since its last clean build are read (written: edited as
// well as created), so the finding tells it to leave a creator's own UI alone; the card, with no turn, reads none.
import { stripComments } from '../../prefabs/vendoring'
import type { SceneCheck, SceneCheckContext, SceneFinding } from './scene-checks'

export const UI_KIT_CHECK_ID = 'ui-drawn-by-hand'

const REACT_ECS_IMPORT = /import\s+(?:\w+\s*,\s*)?\{([^}]*)\}\s*from\s*['"]@dcl\/sdk\/react-ecs['"]/g
const SPECIFIER = /^\s*(?:type\s+)?(\w+)(?:\s+as\s+(\w+))?\s*$/
const OWN_RENDERER = /\b(?:addUiRenderer|setUiRenderer)\s*\(/
// the kit sets uiText inside runtime/, which is skipped: in a script of its own it is text drawn by hand
const UI_TEXT_PROP = /\buiText\s*=\s*\{/

// what the kit draws instead of each bare piece
const INSTEAD: Record<string, string> = {
  Label: 'UiText from ./runtime/uiComponents, or DclText from ./runtime/dclKit',
  Button: 'DclButton from ./runtime/dclKit',
  Input: 'DclInput from ./runtime/dclKit',
  Dropdown: 'DclDropdown from ./runtime/dclKit'
}

function normalized(path: string): string {
  return path.replace(/^\.?\//, '')
}

function isAssistantUi(path: string): boolean {
  return path.endsWith('.tsx') && !/(^|\/)(runtime|custom)\//.test(path)
}

/** The bare React-ECS pieces a script draws with as JSX, by the name React-ECS gives them. */
export function bareUiPieces(text: string): string[] {
  const code = stripComments(text)
  const found = new Set<string>()
  for (const match of code.matchAll(REACT_ECS_IMPORT)) {
    for (const part of match[1].split(',')) {
      const spec = SPECIFIER.exec(part)
      if (spec === null || !(spec[1] in INSTEAD)) continue
      const local = spec[2] ?? spec[1]
      if (new RegExp(`<${local}[\\s/>]`).test(code)) found.add(spec[1])
    }
  }
  return [...found].sort()
}

export function drawsOwnRenderer(text: string): boolean {
  return OWN_RENDERER.test(stripComments(text))
}

export function setsUiText(text: string): boolean {
  return UI_TEXT_PROP.test(stripComments(text))
}

export function* writtenUiFiles({ scripts, written }: SceneCheckContext): Generator<[string, string]> {
  if (!written?.length) return
  const byPath = new Map(Object.entries(scripts).map(([path, text]) => [normalized(path), text]))
  for (const path of new Set(written.map(normalized))) {
    const text = byPath.get(path)
    if (text !== undefined && isAssistantUi(path)) yield [path, text]
  }
}

export const uiDrawnByHand: SceneCheck = (context) => {
  const findings: SceneFinding[] = []
  for (const [path, text] of writtenUiFiles(context)) {
    const pieces = bareUiPieces(text)
    const renderer = drawsOwnRenderer(text)
    const uiText = setsUiText(text)
    if (pieces.length === 0 && !renderer && !uiText) continue
    const uses = [
      ...pieces.map((piece) => `${piece} → ${INSTEAD[piece]}`),
      ...(uiText ? [`uiText on a UiEntity → ${INSTEAD.Label}`] : []),
      ...(renderer ? ['its own UI renderer → addHudItem(slot, render) from ./runtime/hudLayout'] : [])
    ]
    findings.push({
      id: UI_KIT_CHECK_ID,
      level: 'warning',
      title: `${path} draws screen UI by hand`,
      detail: `Use the UI kit instead, so it looks like the rest, follows the UI Theme and moves: ${uses.join('; ')}. ` +
        'A window is mountWindow from ./runtime/uiWindow with DclModal; HUD values are HudChip or mountCompactHud from ./runtime/hudKit. ' +
        'If the creator wrote this UI, leave it as it is and say so; to keep a bare piece on purpose, say why.'
    })
  }
  return findings
}
