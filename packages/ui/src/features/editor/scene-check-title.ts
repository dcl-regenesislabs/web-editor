import { isReservedEntity } from '@dcl-editor/contract'
import type { SceneCheck } from './scene-checks'

export const TITLE_CHECK_ID = 'scene-title-unset'

// what New scene calls one until it is renamed, numbered from the second on (CreateHome.tsx)
const DEFAULT_TITLE = /^my scene( \d+)?$/

export function titleUnset(title: string): boolean {
  const name = title.trim().toLowerCase()
  return name === '' || DEFAULT_TITLE.test(name)
}

export const sceneTitleCheck: SceneCheck = ({ title, snapshot }) => {
  if (title === undefined || !Object.keys(snapshot).some((id) => !isReservedEntity(id))) return []
  if (!titleUnset(title)) return []
  const name = title.trim()
  return [{
    id: TITLE_CHECK_ID,
    level: 'warning',
    title: name === '' ? 'The scene has no name' : `The scene is still called "${name}"`,
    detail: 'Places, the map and the teleport prompt show this name. Rename it in Scene settings (the gear at the top right) ' +
      'or ask the assistant for the name you want. The assistant never picks one itself: it asks.'
  }]
}
