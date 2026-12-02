import type { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { addHudItem } from './runtime/hudLayout'
import { mountStatusHud } from './runtime/statusHud'

export class ModalVisibilityProof {
  private remove: Array<() => void> = []
  constructor(public src: string, public entity: Entity) {}

  start() {
    if (isServer()) return
    this.remove.push(mountStatusHud('top left', () => ({ label: 'ROUND', value: 'Score 0' })))
    // Deliberately broken: previewing the registered dialog draws no content.
    this.remove.push(addHudItem('modal', () => null, { open: () => false }))
  }

  onDestroy() { this.remove.forEach(remove => remove()) }
}
