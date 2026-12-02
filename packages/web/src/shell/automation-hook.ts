import { state } from '@scene/state'
import { isSettling } from '@ui/boot/boot'
import { sceneRpc } from '@ui/engine/bus'
import type { BrowserProject } from '../ai/tools'
import { automationWanted, createAutomation } from './automation'
import type { Preview } from './preview'

// Installs window.__dclEditorAutomation on a page opened with ?editorAutomation; unmount (main.tsx) removes it.
// The tools are made once per opened project, as the assistant makes them once per turn.
export function installAutomation(current: () => Preview | null, toolsFor: (open: Preview) => BrowserProject): void {
  if (!automationWanted(location.search)) return
  let made: { open: Preview; tools: BrowserProject } | null = null
  const open = (): Preview => {
    const preview = current()
    if (preview === null) throw new Error('no project is open')
    return preview
  }
  window.__dclEditorAutomation = createAutomation({
    tools: () => {
      const preview = open()
      if (made?.open !== preview) made = { open: preview, tools: toolsFor(preview) }
      return made.tools
    },
    // boot says edit mode before it has paused the scene, and pauses it a moment after attaching
    ready: () => current() !== null && state.status === 'ready' && state.frozen && !isSettling(),
    flush: () => open().flush(),
    move: (args) => sceneRpc('movePlayerTo', args)
  })
}
