// The editor scene finds the scene by the player's parcel and sends it over the bus. After that the page looks
// up the same one by its id: re-attaching is to the scene already being edited. With none yet, or that one gone,
// it is the preview the page has open: there is never more than one.
import { type LiveSceneInfo } from '@scene/bevy-api/interface'
import { type ResolveDiagnostics } from '@scene/current-scene'
import { state } from '@scene/state'
import { BevyApi } from './bevy-api-web'

export async function resolveInspectableScene(): Promise<{
  scene: LiveSceneInfo | undefined
  diag: ResolveDiagnostics
}> {
  const hash = state.scene?.hash
  const all = (await BevyApi.liveSceneInfo()) ?? []
  return {
    scene: all.find((s) => s.hash === hash) ?? all.find((s) => s.hash.startsWith('b64-') && !s.isSuper && !s.isPortable),
    diag: { parcel: { x: 0, y: 0 }, live: all.length, summary: `looking for ${hash ?? 'no scene'}` }
  }
}
