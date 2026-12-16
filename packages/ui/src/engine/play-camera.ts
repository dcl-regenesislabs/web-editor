import type { PlayCamera } from '@dcl-editor/contract'
import { sceneRpc } from './bus'

export type { PlayCamera }

export function readPlayCamera(): Promise<PlayCamera | null> {
  return sceneRpc<PlayCamera | null>('playCamera')
}
