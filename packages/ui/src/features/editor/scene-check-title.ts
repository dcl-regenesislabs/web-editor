import { isReservedEntity } from '@dcl-editor/contract'
import type { SceneCheck } from './scene-checks'

export const TITLE_CHECK_ID = 'scene-title-unset'

// what the new-scene dialog calls a scene until it is renamed
const DEFAULT_TITLE = 'my scene'

export const sceneTitleCheck: SceneCheck = ({ title, snapshot }) => {
  if (title === undefined || !Object.keys(snapshot).some((id) => !isReservedEntity(id))) return []
  const name = title.trim()
  if (name !== '' && name.toLowerCase() !== DEFAULT_TITLE) return []
  return [{
    id: TITLE_CHECK_ID,
    level: 'warning',
    title: name === '' ? 'The scene has no name' : `The scene is still called "${name}"`,
    detail: 'Places, the map and the teleport prompt show this name. Rename it in Scene settings (the gear at the top right) ' +
      'or ask the assistant for the name you want. The assistant never picks one itself: it asks.'
  }]
}
