import { state } from '@scene/state'
import { isSettling } from '@ui/boot/boot'
import { sceneRpc } from '@ui/engine/bus'
import type { BrowserProject } from '../ai/tools'
import { automationWanted, createAutomation } from './automation'

// Installs window.__dclEditorAutomation on a page opened with ?editorAutomation; unmount (main.tsx) removes it.
export function installAutomation(tools: () => BrowserProject, open: () => boolean): void {
  if (!automationWanted(location.search)) return
  window.__dclEditorAutomation = createAutomation({
    tools,
    // boot says edit mode before it has paused the scene, and pauses it a moment after attaching
    ready: () => open() && state.status === 'ready' && state.frozen && !isSettling(),
    move: (args) => sceneRpc('movePlayerTo', args)
  })
}
