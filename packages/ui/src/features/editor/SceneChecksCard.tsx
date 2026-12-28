import { useEffect, useRef, useState } from 'react'
import { state } from '@scene/state'
import { Button, Chip } from '../../ds'
import { DclAlert, DclChevronDown, DclClose, DclWarning } from '../../dcl-icons'
import { IconBot, IconFolder, IconFrame, IconPrefab } from '../../icons'
import { useUnusedFiles } from '../../unused-files'
import { REVIEW_UNUSED_ACTION, reviewUnusedFiles, unusedFilesFinding } from './unused-finding'
import { useStore } from '../../core/store'
import { oneLine } from '../../ai/kit-context'
import { revealPrefab } from '../../panels/prefab-store'
import { askAssistant, canAskAssistant, prefillAssistant } from '../../panels/ai-store'
import { THUMBNAIL_FIX_ACTION } from './scene-check-thumbnail'
import { TITLE_CHECK_ID } from './scene-check-title'
import { uiFocusEntity, uiSelectEntity } from '../../actions/selection'
import { uiPlay } from '../../actions/playback'
import css from './scene-checks.css?inline'
import { registerCss } from '../../ds/styles/registry'
import { useSceneHealth } from './scene-health'
import { scheduleSceneChecks } from './scene-check-context'
import { advancedOffered } from './entry-mode'
import {
  allowBlockedPlay,
  findingIdentity,
  findingsSummary,
  useSceneChecksFlash,
  useSceneFindings,
  type SceneCheckLevel,
  type SceneFinding
} from './scene-checks'

registerCss('features/editor/scene-checks', 'features', css)

const IDLE_REFRESH_MS = 15_000

const PANEL_ACTIONS = new Set(['reveal-prefab', REVIEW_UNUSED_ACTION])
const FIX_ICON: Record<string, JSX.Element> = {
  [THUMBNAIL_FIX_ACTION]: <IconBot />,
  'select-entity': <IconFrame />,
  'reveal-prefab': <IconPrefab />,
  [REVIEW_UNUSED_ACTION]: <IconFolder />
}

const LEVEL_LABEL: Record<SceneCheckLevel, string> = {
  blocker: 'Blocks Play',
  'play-blocker': 'Blocks Play',
  warning: 'Warning'
}

// Delegates to the store's own identity so "dismiss until this changes" means
// exactly what the store means by "changed" — dismissing a finding and then
// editing the number it names must bring the card back. The positional suffix
// stays: two findings that agree on everything must stay separately dismissable.
function findingKey(finding: SceneFinding, index: number): string {
  return `${findingIdentity(finding)}|${index}`
}

// What "dismiss until this changes" compares. It has to be the same identity the
// list renders by: two findings of one rule on two entities share an id and can
// share a detail, and folding them together dismissed both at once.
// Findings the assistant can fix by editing the scene: the thumbnail already goes to it with
// a style for the creator to fill in, which unused files to delete is the creator's call, and
// the scene's name is the creator's to pick.
function assistantFixable(finding: SceneFinding): boolean {
  const action = finding.fix?.action
  return action !== THUMBNAIL_FIX_ACTION && action !== REVIEW_UNUSED_ACTION && finding.id !== TITLE_CHECK_ID
}

export function fixRequest(findings: SceneFinding[]): string {
  // a title can hold an entity's name, which the scene's author wrote and this sends as the creator's words
  const lines = findings.map((f) => `${oneLine(f.title, 200)}. ${oneLine(f.detail, 1000)}`)
  if (lines.length === 1) return `Fix this problem the scene check found: ${lines[0]}`
  return `Fix these problems the scene check found:\n${lines.map((line) => `- ${line}`).join('\n')}`
}

function signatureOf(findings: SceneFinding[]): string {
  return findings.map((finding, index) => findingKey(finding, index)).join('&')
}

export function SceneChecksCard(): JSX.Element | null {
  const checked = useSceneFindings()
  const flash = useSceneChecksFlash()
  const frozen = useStore(() => state.frozen)
  const saveStatus = useStore(() => state.saveStatus)
  const health = useSceneHealth()
  const files = useUnusedFiles(frozen)
  const unusedFinding = frozen ? unusedFilesFinding(files.unused, files.older) : null
  const findings = unusedFinding === null ? checked : [...checked, unusedFinding]
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState('')
  const seenBlocking = useRef<Set<string> | null>(null)

  useEffect(() => {
    scheduleSceneChecks()
  }, [frozen, saveStatus])

  useEffect(() => {
    const timer = setInterval(scheduleSceneChecks, IDLE_REFRESH_MS)
    return () => clearInterval(timer)
  }, [])

  useEffect(() => {
    if (flash === 0) return
    setDismissed('')
    setOpen(true)
  }, [flash])

  useEffect(() => {
    const blocking = findings.filter((finding) => finding.level !== 'warning').map(findingIdentity)
    const prev = seenBlocking.current
    seenBlocking.current = new Set(blocking)
    if (prev === null) return
    if (blocking.some((identity) => !prev.has(identity))) {
      setDismissed('')
      setOpen(true)
    }
  }, [findings])

  const signature = signatureOf(findings)
  if (findings.length === 0 || signature === dismissed) return null

  const summary = findingsSummary(findings)
  const fixable = canAskAssistant() ? findings.filter(assistantFixable) : []

  // these open a panel of the whole editor; where it isn't offered they would do nothing
  const ownFix = (finding: SceneFinding): SceneFinding['fix'] =>
    finding.fix !== undefined && (advancedOffered() || !PANEL_ACTIONS.has(finding.fix.action)) ? finding.fix : undefined
  const runFix = (finding: SceneFinding): void => {
    const action = finding.fix?.action
    if (action === 'reveal-prefab' && finding.folder !== undefined) revealPrefab(finding.folder)
    if (action === THUMBNAIL_FIX_ACTION) prefillAssistant('Make a thumbnail for this scene in a … style')
    if (action === REVIEW_UNUSED_ACTION) reviewUnusedFiles()
    if (action === 'select-entity' && finding.entityId !== undefined) {
      uiSelectEntity(finding.entityId, false, false)
      uiFocusEntity(finding.entityId)
    }
  }

  return (
    <div className={`eui-checks${summary.blocking > 0 ? ' blocking' : ''}${health === null ? '' : ' stacked'}`}>
      <div className="eui-checks-head">
        <button className="bar" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          <span className="ic" aria-hidden="true">
            {summary.blocking > 0 ? <DclAlert /> : <DclWarning />}
          </span>
          <b>{summary.text}</b>
          <span className={open ? 'caret open' : 'caret'} aria-hidden="true">
            <DclChevronDown size="sm" />
          </span>
        </button>
        {fixable.length > 0 && (
          <Button
            variant="primary"
            tip={fixable.length > 1 ? 'Ask the assistant to fix all of these' : 'Ask the assistant to fix it'}
            onClick={() => askAssistant(fixRequest(fixable))}
          >
            <IconBot />
            {fixable.length > 1 ? 'Fix all' : 'Fix'}
          </Button>
        )}
        {summary.blocking > 0 && (
          <Button
            variant="ghost"
            tip="Run the scene without fixing this"
            onClick={() => {
              allowBlockedPlay()
              void uiPlay()
            }}
          >
            Play anyway
          </Button>
        )}
        <button
          className="eui-stall-x"
          aria-label="Dismiss"
          data-tip="Dismiss until this changes"
          onClick={() => setDismissed(signature)}
        >
          <DclClose size="sm" />
        </button>
      </div>
      {open && (
        <ul className="eui-checks-list">
          {findings.map((finding, index) => {
            const fix = ownFix(finding)
            return (
              <li key={findingKey(finding, index)} className={finding.level}>
                <div className="top">
                  <Chip tone={finding.level === 'warning' ? 'warning' : 'danger'}>
                    {LEVEL_LABEL[finding.level]}
                  </Chip>
                  <b>{finding.title}</b>
                  {(fix !== undefined || fixable.includes(finding)) && (
                    <span className="act">
                      {fix !== undefined && (
                        <Button variant={fixable.includes(finding) ? 'secondary' : 'primary'} onClick={() => runFix(finding)}>
                          {FIX_ICON[fix.action]}
                          {fix.label}
                        </Button>
                      )}
                      {fixable.includes(finding) && (
                        <Button variant="primary" tip="Ask the assistant to fix it" onClick={() => askAssistant(fixRequest([finding]))}>
                          <IconBot />
                          Fix
                        </Button>
                      )}
                    </span>
                  )}
                </div>
                <p>{finding.detail}</p>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
