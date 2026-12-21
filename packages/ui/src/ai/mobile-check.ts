// The phone check as one fixed path, so it runs the same however the model would have walked it: play as
// on a 1600x720 phone, measure the HUD as it looks during play (every modal closed, the declared touch buttons
// shown), open every modal the shared HUD layout holds (editor::HudPreview) and measure each, then apply the layout, HUD-coverage and touch-button rules in code (mobile-rules.ts).
// A state that passes returns no picture: its pictures were nearly all of a check's result, and too much of one to send.
import { validationDelay } from '../engine/validation-delay'
import { object, resultPictureLimit } from '@dcl-editor/contract'
import { writeCustomComponent } from '@scene/inspector'
import { state } from '@scene/state'
import { cmd } from '../engine/cmd'
import { stateIssues, touchIssues, touchLayout, usedActions, visibleButtons, type Canvas, type Issue, type MeasuredNode } from './mobile-rules'
import { playtest, playtestPlatform, startLayoutPlay } from './playtest'
import { checkedNodes, unmeasurable } from './ui-measure'
import { captureView, type ViewCapture } from './view'
import { viewRequest } from './view-request'

type Snapshot = Record<string, Record<string, unknown>>

const PREVIEW = 'editor::HudPreview'
const MAX_MODALS = 6
// what hudLayout reads as "every modal closed"; -1 leaves the scene's own open() in charge
const ALL_CLOSED = -2
const NO_PREVIEW = -1
const UI_READY_MS = 5000
// frames for the scene to read the preview and the engine to lay the dialog out
const SETTLE_MS = 500

async function sleep(ms: number, signal: AbortSignal): Promise<void> {
  await validationDelay(ms)
  signal.throwIfAborted()
}

function canvasOf(snapshot: Snapshot): Canvas | null {
  const info = snapshot['0']?.UiCanvasInformation
  if (!object(info) || typeof info.width !== 'number' || typeof info.height !== 'number') return null
  const area = object(info.interactableArea) ? info.interactableArea : {}
  const side = (key: string) => typeof area[key] === 'number' ? area[key] as number : 0
  return { width: info.width, height: info.height, interactable: { left: side('left'), top: side('top'), right: side('right'), bottom: side('bottom') } }
}

function modalCount(snapshot: Snapshot): number | null {
  for (const components of Object.values(snapshot)) {
    const transform = components.UiTransform
    const id = object(transform) && typeof transform.elementId === 'string' ? /^hud:modals:(\d+)$/.exec(transform.elementId) : null
    if (id !== null) return Number(id[1])
  }
  return null
}

async function untilUi(signal: AbortSignal, requireFeedback: boolean): Promise<Snapshot> {
  const until = Date.now() + UI_READY_MS
  for (;;) {
    const snapshot = await cmd.crdtSnapshot()
    signal.throwIfAborted()
    if (canvasOf(snapshot) !== null && modalCount(snapshot) !== null && (!requireFeedback || unmeasurable(snapshot) === null)) return snapshot
    if (Date.now() > until) return snapshot
    await sleep(200, signal)
  }
}

interface StateResult { state: string; measured: number; unmeasured: number; passed: boolean; view?: ViewCapture }

function hasModalContent(name: string, nodes: MeasuredNode[], snapshot: Snapshot): boolean {
  const root = nodes.find(node => node.elementId === `hud:modal:${name.slice('modal '.length)}`)
  if (root === undefined) return false
  return nodes.some(node => {
    if (node.elementId === undefined || node.elementId.startsWith('hud:') || node.rect[2] <= 0 || node.rect[3] <= 0) return false
    let parent = node.parent
    const seen = new Set<number>()
    while (parent !== undefined && parent !== 0 && !seen.has(parent)) {
      if (parent === root.entity) return true
      seen.add(parent)
      const transform = snapshot[String(parent)]?.UiTransform
      parent = object(transform) && typeof transform.parent === 'number' ? transform.parent : undefined
    }
    return false
  })
}

async function measureState(name: string, controlsShown: boolean, signal: AbortSignal): Promise<{ result: StateResult; issues: Issue[]; snapshot: Snapshot }> {
  const snapshot = await cmd.crdtSnapshot()
  const canvas = canvasOf(snapshot)
  const checked = checkedNodes(snapshot)
  const issues: Issue[] = canvas === null
    ? [{ rule: 'setup', state: name, detail: 'the engine reported no UiCanvasInformation' }]
    : stateIssues(name, canvas, checked, controlsShown ? touchLayout(snapshot['0']?.TouchScreenControls) : null)
  if (name.startsWith('modal ') && !hasModalContent(name, checked.nodes, snapshot)) {
    issues.push({ rule: 'M1', state: name, detail: 'no visible content was measured inside the requested dialog; unrelated HUD panels do not count. Give its panel a uiTransform elementId, and make its render draw the dialog whenever it is called (open() decides when it shows)' })
  }
  return { result: { state: name, measured: checked.nodes.length, unmeasured: checked.unnamed, passed: true }, issues, snapshot }
}

// Only a state with an issue is pictured, while it is still on screen, and from the editor's own view: with no target
// an embedded phone preview is pictured instead, another runtime than the one these rules measured.
async function picture(result: StateResult, issues: Issue[], accept: (view: unknown) => boolean, signal: AbortSignal): Promise<void> {
  result.passed = !issues.some((issue) => issue.state === result.state)
  if (result.passed) return
  const view = await captureView(viewRequest({ target: 'editor' }), signal)
  if (accept(view)) result.view = view
}

function pictureNote(states: StateResult[]): string {
  const passed = states.filter((s) => s.passed).map((s) => s.state)
  const full = states.filter((s) => !s.passed && s.view === undefined).map((s) => s.state)
  return 'A state with an issue comes with a picture of the editor view the rules measured.' +
    (passed.length > 0 ? ` Passed, no picture: ${passed.join(', ')}.` : '') +
    (full.length > 0 ? ` Has issues but no picture, the result was full: ${full.join(', ')}.` : '')
}

/** The project's files, for the input actions its code reads. */
export type ProjectSources = () => Promise<ReadonlyMap<string, Uint8Array>>

function decoded(files: ReadonlyMap<string, Uint8Array>): Array<[string, string]> {
  const decoder = new TextDecoder()
  return [...files].filter(([path]) => /\.tsx?$/.test(path)).map(([path, bytes]) => [path, decoder.decode(bytes)])
}

/** Measure every screen state of the scene's UI on a phone and check it; leaves the mobile playtest running. */
export async function mobileCheck(signal: AbortSignal, sources: ProjectSources, stopping = false): Promise<unknown> {
  signal.throwIfAborted()
  const began = Date.now()
  const needsStart = state.frozen || playtestPlatform() !== 'mobile'
  const layoutOnly = needsStart && stopping
  if (layoutOnly) await startLayoutPlay(signal)
  else if (needsStart) await playtest({ action: 'start', platform: 'mobile' }, signal)
  signal.throwIfAborted()
  const playing = Date.now()
  const first = await untilUi(signal, layoutOnly)
  const ready = Date.now()
  const blocked = unmeasurable(first)
  // nothing can be measured: the modals can't be found either, and a check of no nodes would pass
  let modals = blocked === null ? modalCount(first) : null
  const states: StateResult[] = []
  const issues: Issue[] = []
  if (blocked !== null) {
    issues.push({ rule: 'setup', state: 'hud', detail: `nothing could be measured (${blocked.reason}): ${blocked.why} ${blocked.instead}` })
  } else if (modals === null) {
    issues.push({ rule: 'setup', state: 'hud', detail: 'the scene has no HUD from ./runtime/hudLayout: place every panel with addHudItem, or check the layout by hand from the code and a view picture' })
  }
  const accept = resultPictureLimit()
  let hud: Awaited<ReturnType<typeof measureState>>
  let used: string[]
  let inspected: number
  let visible: ReturnType<typeof visibleButtons>
  try {
    if (modals !== null) {
      await writeCustomComponent('0', PREVIEW, { modal: ALL_CLOSED })
      await sleep(SETTLE_MS, signal)
    }
    hud = await measureState('hud', true, signal)
    if (layoutOnly && modals !== null) {
      // Other panels can register between the first frame and the HUD settling.
      const settled = modalCount(hud.snapshot)
      if (settled === null || unmeasurable(hud.snapshot) !== null) {
        issues.push({ rule: 'setup', state: 'hud', detail: 'The HUD disappeared before it could be measured. Check again once the scene is ready.' })
      } else modals = Math.max(modals, settled)
    }
    states.push(hud.result)
    issues.push(...hud.issues)
    visible = visibleButtons(hud.snapshot['0']?.TouchScreenControls)
    // the touch rules are about the HUD: checked before a modal covers it, so its picture can show them
    used = usedActions(decoded(await sources()))
    issues.push(...touchIssues(used, visible))
    await picture(hud.result, issues, accept, signal)
    inspected = Date.now()
    for (let k = 0; k < Math.min(modals ?? 0, MAX_MODALS); k++) {
      await writeCustomComponent('0', PREVIEW, { modal: k })
      await sleep(SETTLE_MS, signal)
      const modal = await measureState(`modal ${k}`, false, signal)
      states.push(modal.result)
      issues.push(...modal.issues)
      await picture(modal.result, modal.issues, accept, signal)
    }
  } finally {
    if (modals !== null) await writeCustomComponent('0', PREVIEW, { modal: NO_PREVIEW })
  }
  return {
    timingMs: { start: playing - began, ready: ready - playing, hud: inspected - ready, modals: Date.now() - inspected, ...(layoutOnly ? { layoutOnly } : {}) },
    passed: issues.length === 0,
    platform: 'mobile',
    canvas: canvasOf(hud.snapshot),
    touch: { used, visible },
    issues,
    ...((modals ?? 0) > MAX_MODALS ? { note: `only the first ${MAX_MODALS} of ${modals} modals were opened` } : {}),
    pictures: pictureNote(states),
    states
  }
}
