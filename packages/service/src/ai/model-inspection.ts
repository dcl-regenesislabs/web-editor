import type { BrowserToolName } from '../../../contract/src/assistant.ts'
import type { EditorToolContent } from '../../../contract/src/editor-tools.ts'
import type { observations } from './measurements.ts'
import type { ModelBuilds } from './model-builds.ts'
import { includesOperation } from './module-writer.ts'
import type { turnTiming } from './turn-timing.ts'

const LOOKS_AT_SCENE = new Set<BrowserToolName>(['view', 'playtest', 'mobile_check', 'ui_layout'])
/** A view placed by the assistant (from, lookAt or an entity) looks around; one of the running game is a check. */
export function exploring(name: string, args: Record<string, unknown>): boolean {
  return name === 'view' && args.target === undefined && (args.from !== undefined || args.lookAt !== undefined || args.entity !== undefined)
}
export const standInsNote = (building: string[]): string =>
  `Still building, shown as stand-ins: ${building.join(', ')}. Their builds report when done. Continue other work. A view aimed at a pending entity waits for its model.`

/** Snapshot the pending work before capture. A review may finish while the camera is moving. */
export async function prepareInspection(name: BrowserToolName, args: Record<string, unknown>,
  builds: Pick<ModelBuilds, 'targets' | 'settled'>, timing: ReturnType<typeof turnTiming>,
  measures: ReturnType<typeof observations>, signal?: AbortSignal) {
  if (name === 'build') {
    const remaining = builds.targets.beforeBuild()
    if (remaining) {
      measures.add('build.afterEarlyView')
      await timing.wait('build:art', remaining)
      signal?.throwIfAborted()
    }
  }
  const explore = exploring(name, args)
  const entity = explore && typeof args.entity === 'string' ? args.entity : undefined
  const pending = entity === undefined ? undefined : builds.targets.wait(entity)
  if (pending) {
    measures.add('view.targetWait')
    await timing.wait('target:art', pending)
    signal?.throwIfAborted()
  }
  const inspection = explore ? builds.targets.inspection(entity) : undefined
  if (inspection?.preliminary) measures.add('view.preliminary')
  if (!pending && !inspection?.inProgress && (LOOKS_AT_SCENE.has(name) || (name === 'scene_request' && includesOperation(args.request, 'createPrefab')))) {
    await timing.wait(name + ':art', builds.settled())
    signal?.throwIfAborted()
  }
  return (content: EditorToolContent[]) => {
    if (entity !== undefined && content.some(part => part.type === 'image')) {
      timing.entityPicture()
      measures.add('view.entityPicture')
      if (inspection?.preliminary) measures.add('view.preliminaryPicture')
    }
    if (inspection?.preliminary) {
      content.push({ type: 'text', text: 'Preliminary export. Studio review may still edit it. Continue independent work now. Build waits for this order to finish.' })
    }
    if (inspection?.standIns.length) {
      if (pending) measures.add('view.otherTargetsPending')
      content.push({ type: 'text', text: standInsNote(inspection.standIns) })
    }
    return !!inspection?.inProgress
  }
}
