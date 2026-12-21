// The scene's screen UI as the engine laid it out right now, on whatever the game runs as: the
// desktop canvas, or a 1600x720 phone when playtesting started with platform mobile. Measuring
// changes nothing, so a dialog opened by playtest click or input is measured open. With check,
// it runs the whole phone check instead (mobile-check.ts).
import { state } from '@scene/state'
import { cmd } from '../engine/cmd'
import { mobileCheck, type ProjectSources } from './mobile-check'
import { playtestPlatform } from './playtest'
import { measuredNodes, unmeasurable, type Components } from './ui-measure'
import { captureView } from './view'
import { viewRequest } from './view-request'

const LAYOUT_SETTLE_MS = 500

function measure(snapshot: Record<string, Components>): Record<string, unknown> {
  const root = snapshot['0'] ?? {}
  const blocked = unmeasurable(snapshot)
  if (blocked !== null) return { canvas: root.UiCanvasInformation, measured: false, unmeasurable: blocked.reason, why: blocked.why, instead: blocked.instead }
  const { nodes, unnamed, skipped } = measuredNodes(snapshot)
  return {
    canvas: root.UiCanvasInformation,
    measured: true,
    nodes,
    ...(nodes.length === 0 ? { note: 'no measured node is on screen now: mobile_check opens every modal itself and measures it open' } : {}),
    ...(unnamed > 0 ? { unmeasured: `${unnamed} UI nodes have no elementId and were not measured` } : {}),
    // text and press targets are what the layout rules check: name them so a short node list is not read as a pass
    ...(skipped.length > 0 ? { notChecked: skipped } : {})
  }
}

export async function uiLayout(request: Record<string, unknown>, signal: AbortSignal, sources?: ProjectSources): Promise<unknown> {
  signal.throwIfAborted()
  if (request.check === true) {
    if (sources === undefined) throw new Error('The mobile check needs the project files.')
    return mobileCheck(signal, sources, request.layoutOnly === true)
  }
  if (state.frozen) throw new Error('Start playtesting first (platform mobile for the phone layout): the UI is laid out while the game runs.')
  let layout = measure(await cmd.crdtSnapshot())
  // right after a playtest starts the engine can write the layout a frame or two late: look again before blaming it
  if (layout.unmeasurable === 'explorer-has-no-layout-feedback') {
    await new Promise((resolve) => setTimeout(resolve, LAYOUT_SETTLE_MS))
    signal.throwIfAborted()
    layout = measure(await cmd.crdtSnapshot())
  }
  signal.throwIfAborted()
  // the editor's own view: with no target an embedded phone preview is pictured, which is not what was measured
  const view = await captureView(viewRequest({ target: 'editor' }), signal)
  return { platform: playtestPlatform(), ...layout, view }
}
