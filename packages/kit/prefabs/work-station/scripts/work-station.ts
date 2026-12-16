import type { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { registerStation } from '~runtime/carry'
import { declareInteractButtons } from '~runtime/interactPrompt'

export class WorkStation {
  constructor(
    public src: string,
    public entity: Entity,
    /** "counter" holds one item; "hold to work" turns it while a player holds F (the phone's second button); "timed" turns it by itself (cooking). */
    public mode: 'counter' | 'hold to work' | 'timed' = 'counter',
    /** Comma-separated pairs of item names in the form "Input > Output". */
    public turns: string = '',
    /** Seconds of work (or of waiting, when timed) each turn takes. */
    public seconds: number = 3,
    /** Kinds this station takes, comma-separated; empty takes anything. */
    public accepts: string = '',
    /** Putting one kind on another makes a third, in the form "First + Second > Result". */
    public combines: string = '',
    public putVerb: string = 'Put down',
    public takeVerb: string = 'Take',
    public workVerb: string = 'Chop',
    /** Metres a player can be from it to use it. */
    public range: number = 2,
    /** Height above the station's origin where an item sits. */
    public itemHeight: number = 1.05,
    /** Local avatar motion during held work. Enable ALLOW_TO_TRIGGER_AVATAR_EMOTE in the scene. */
    public workAnimation: 'none' | 'chop' | 'stir' = 'none',
    /** Loop this clip on the direct model child while work is active. */
    public workClip: string = '',
    /** Face the station in place before a held emote. Requires ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE. */
    public faceWork: boolean = false
  ) {}

  start(): void {
    const root = this.src.replace(/\/scripts\/?$/, '')
    const file = { none: '', chop: 'emotes/Chop_emote.glb', stir: 'emotes/Stir_emote.glb' }[this.workAnimation]
    registerStation({
      workClip: this.workClip,
      faceWork: this.faceWork,
      workEmote: file ? `${root}/${file}` : '',
      entity: this.entity,
      mode: this.mode === 'hold to work' ? 'hold' : this.mode,
      accepts: this.accepts,
      turns: this.turns,
      combines: this.combines,
      seconds: this.seconds,
      range: this.range,
      itemHeight: this.itemHeight,
      putVerb: this.putVerb,
      takeVerb: this.takeVerb,
      workVerb: this.workVerb
    })
    if (isServer()) return
    declareInteractButtons(this.mode === 'hold to work' ? 'chop' : undefined)
  }
}
