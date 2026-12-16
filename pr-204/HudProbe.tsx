import ReactEcs from '@dcl/sdk/react-ecs'
import { type Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { addHudItem } from './runtime/hudLayout'
import { HudChip, HudStatus, mountCompactHud } from './runtime/hudKit'

const COIN = 'assets/images/icons/game-icons-two-coins.png'

export class HudProbe {
  constructor(public src: string, public entity: Entity) {}

  start() {
    if (isServer()) return
    mountCompactHud(() => ({ objective: 'Juntá las 10 monedas doradas', score: '3/10', scoreLabel: 'Monedas', scoreIcon: COIN, status: 'Tiempo 0:12' }))
    addHudItem('top', () => <HudChip label="Tiempo" value="0:12" id="probe-tiempo" />)
    addHudItem('left', () => <HudChip label="Récord" value="0:54.2" id="probe-record" />)
    addHudItem('left', () => <HudChip label="Mejoras" icon={COIN} value="12" id="probe-mejoras" />)
    addHudItem('left', () => <HudChip label="Ingredientes por entregar hoy" icon={COIN} value="3" id="probe-long" />)
    addHudItem('left', () => <HudStatus text="Racha de monedas x3" id="probe-status" />)
    addHudItem('right', () => <HudChip label="Moneda / s" icon={COIN} value="1.5" id="probe-mps" />)
    addHudItem('right', () => <HudChip label="Vidas" value="3" id="probe-vidas" />)
    addHudItem('right', () => <HudChip label="Монеты" icon={COIN} value="7" id="probe-cyrillic" />)
    addHudItem('right', () => <HudChip label="ВРЕМЯ" value="1:05" id="probe-cyrillic-caps" />)
  }
}
