import { InputAction, PointerEventType, inputSystem, type Entity } from '@dcl/sdk/ecs'
import { mountRunHud, type RunHudProps } from './runtime/gameHud'
import { declareTouchButtons } from './runtime/hudLayout'

export class RunHudFixture {
  private run: RunHudProps = {
    title: 'Rooftop Run', objective: 'Collect three tokens and reach the finish',
    elapsedMs: 42300, bestMs: 42300, phase: 'running', checkpoint: 1, checkpoints: 2,
    collected: 2, collectibles: 3, health: 75, maxHealth: 100, respawnSeconds: 0,
    notice: 'Checkpoint reached', accentColor: '#FFC459',
    restart: () => { this.run.phase = 'running'; this.run.notice = 'Restarted'; }
  }
  constructor(public src: string, public entity: Entity) {}
  start() {
    declareTouchButtons([InputAction.IA_PRIMARY, InputAction.IA_SECONDARY])
    mountRunHud(() => this.run)
  }
  update() {
    if (inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)) this.run.phase = 'finished'
    if (inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)) this.run.hud = this.run.hud === 'Big timer' ? 'Full' : 'Big timer'
  }
}
