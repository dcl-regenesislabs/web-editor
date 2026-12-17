import type { Entity } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'
import type { ColorHex } from '../../../src/scripts/runtime/authoring'
import { registerNode } from '../../../src/scripts/runtime/harvest'
import { declareInteractButtons } from '../../../src/scripts/runtime/interactPrompt'

// a project path is kept; anything else is a file in this prefab's folder (src is its scripts/ directory)
function fileIn(src: string, path: string): string {
  const trimmed = path.trim()
  if (trimmed === '' || trimmed.startsWith('assets/')) return trimmed
  return `${src.replace(/\/scripts\/?$/, '')}/${trimmed}`
}

// faster copies of the default swing (scripts/generate-fast-swings.mjs), for players an upgrade makes gather faster;
// a swing of the creator's own has none and keeps its pace
const DEFAULT_SWING = 'emotes/Mine_emote.glb'
const FAST_SWINGS = [1.5, 2, 2.5].map((speed) => ({ speed, file: `emotes/Mine_${Math.round(speed * 100)}_emote.glb` }))

export class ResourceNode {
  constructor(
    public src: string,
    public entity: Entity,
    /** What a player gets, e.g. "Wood". Work Stations, recipes and scripts match items by this word. */
    public kind: string = 'Gold Ore',
    /** The prompt's verb, e.g. "Chop", "Mine", "Fish"; "{item}" marks where the kind goes, otherwise it follows the verb. */
    public gatherVerb: string = 'Mine',
    /** Seconds a player stays beside it for one; 0 is instant. */
    public seconds: number = 5,
    /** How many it gives before it runs out; 0 never runs out. */
    public uses: number = 3,
    /** Seconds from running out to coming back; 0 waits for the next round. */
    public respawnSeconds: number = 30,
    /** While it is empty: "show timer" keeps it in place with a floating countdown; "hide" makes it disappear until it is back. */
    public whenEmpty: 'show timer' | 'hide' = 'show timer',
    /** The countdown line; "{time}" marks where the wait goes ("0:24"), otherwise it follows the text. */
    public emptyText: string = 'Back in {time}',
    /** The line shown instead when it only comes back with the next round (respawnSeconds 0). */
    public emptyRoundText: string = 'Back next round',
    /** Metres a player can be from it to gather, and must stay within while gathering. */
    public range: number = 2,
    /** Height above the node's origin where the progress bar floats. */
    public barHeight: number = 1.6,
    /** What the kind looks like in a hand, on a station or on the floor when no Pickup Item of that kind gives it a look: a file in this prefab's folder or a project path (assets/...). */
    public heldModel: string = 'models/ore.glb',
    /** Model in the gatherer's right hand while the bar fills: a file in this prefab's folder or a project path (assets/...); empty for bare hands. */
    public tool: string = 'models/pickaxe.glb',
    /** Emote the gatherer plays in a loop while the bar fills; empty for none. */
    public swingEmote: string = 'emotes/Mine_emote.glb',
    /** Emote the gatherer plays once as the item lands in their hand; empty for none. */
    public takeEmote: string = 'emotes/Pickup_Table_emote.glb',
    /** Sound of each strike, once a second while the bar fills; empty for none. */
    public hitSound: string = 'sounds/mining.mp3',
    /** Sound as the item lands in the hand; empty for none. */
    public doneSound: string = 'sounds/pop.mp3',
    /** Colour of the chips that fly off it on each strike. */
    public chipColor: ColorHex = '#8C847A',
    /** An upgrade a Shop sells that makes players gather here faster, e.g. "Better Pickaxe"; empty for none. */
    public fasterWith: string = '',
    /** How much faster each level of that upgrade makes gathering, in percent: 50 makes level 1 take 1/1.5 of the time, level 2 half. */
    public fasterPercent: number = 50
  ) {}

  start(): void {
    registerNode({
      entity: this.entity,
      kind: this.kind,
      gatherVerb: this.gatherVerb,
      seconds: this.seconds,
      uses: this.uses,
      respawnSeconds: this.respawnSeconds,
      whenEmpty: this.whenEmpty,
      emptyText: this.emptyText,
      emptyRoundText: this.emptyRoundText,
      range: this.range,
      barHeight: this.barHeight,
      heldModel: fileIn(this.src, this.heldModel),
      feel: {
        tool: fileIn(this.src, this.tool),
        swingEmote: fileIn(this.src, this.swingEmote),
        fastSwings: this.swingEmote.trim() === DEFAULT_SWING ? FAST_SWINGS.map((fast) => ({ speed: fast.speed, src: fileIn(this.src, fast.file) })) : [],
        takeEmote: fileIn(this.src, this.takeEmote),
        hitSound: fileIn(this.src, this.hitSound),
        doneSound: fileIn(this.src, this.doneSound),
        chips: Color4.fromHexString(this.chipColor)
      },
      faster: this.fasterWith.trim() === '' ? undefined : { upgrade: this.fasterWith.trim(), percent: this.fasterPercent }
    })
    if (isServer()) return
    declareInteractButtons()
  }

}
