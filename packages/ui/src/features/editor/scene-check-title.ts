import { isReservedEntity } from '@dcl-editor/contract'
import type { SceneCheck } from './scene-checks'

export const TITLE_CHECK_ID = 'scene-title-unset'

// what the new-scene dialog calls a scene until it is renamed
const DEFAULT_TITLE = 'my scene'

// The assistant may not change a published identity, so the finding tells it to pass the rename on.
export const sceneTitleCheck: SceneCheck = ({ title, snapshot }) => {
  if (title === undefined || !Object.keys(snapshot).some((id) => !isReservedEntity(id))) return []
  const name = title.trim()
  if (name !== '' && name.toLowerCase() !== DEFAULT_TITLE) return []
  return [{
    id: TITLE_CHECK_ID,
    level: 'warning',
    title: name === '' ? 'The scene has no name' : `The scene is still called "${name}"`,
    detail: 'Places, the map and the teleport prompt show this name. Rename the scene from its card\'s menu on the home page. ' +
      'The assistant cannot change the title: it tells the creator instead.'
  }]
}
