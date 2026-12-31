import type { Entity } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'
import { registerPickup } from '~runtime/carry'
import { declareInteractButtons } from '~runtime/interactPrompt'

// the emote files ship in this prefab's emotes/ folder; "from the floor" holds the picker still while it plays
const PICK_EMOTES = {
  'from a table': { file: 'emotes/Pickup_Table_emote.glb', holdSeconds: 0 },
  'from the floor': { file: 'emotes/Pickup_Floor_emote.glb', holdSeconds: 1.9 }
}

const HOLD_EMOTES = {
  'one hand': 'emotes/Carry_One_Hand_emote.glb',
  'both hands': 'emotes/Carry_Both_Hands_emote.glb'
}

export class PickupItem {
  constructor(
    public src: string,
    public entity: Entity,
    /** Item name. Stations, recipes and scripts match items by this word. */
    public kind: string = 'Item',
    /** "one item" is this thing itself; "endless" hands out a new one every time (a crate); "look only" is hidden and only gives the kind its look. */
    public supply: 'one item' | 'endless' | 'look only' = 'one item',
    /** The prompt's verb; "{item}" marks where the kind goes, otherwise it follows the verb. */
    public pickVerb: string = 'Pick up',
    public dropVerb: string = 'Drop',
    public throwable: boolean = false,
    public throwVerb: string = 'Throw',
    /** Metres a player can be from it to pick it up. */
    public range: number = 2,
    /** Size in the hand, relative to the placed size. */
    public heldScale: number = 1,
    /** After a script uses it up, it comes back home after this many seconds; 0 waits for the next round. */
    public returnSeconds: number = 0,
    /** The picker reaches for it: "from the floor" squats and holds them still for 2 s. Off keeps a fast game fast. */
    public pickAnimation: 'none' | 'from a table' | 'from the floor' = 'none',
    /** Arms while carrying. "both hands" fits an item 0.4 m wide in the hand, "one hand" a handle or cup about 7 cm thick. Enable ALLOW_TO_TRIGGER_AVATAR_EMOTE in the scene. */
    public holdPose: 'none' | 'one hand' | 'both hands' = 'none'
  ) {}

  start(): void {
    const emote = this.pickAnimation === 'none' ? null : PICK_EMOTES[this.pickAnimation]
    // src is the script's directory (custom/<slug>/scripts); the emotes sit one level up
    const root = this.src.replace(/\/scripts\/?$/, '')
    registerPickup({
      entity: this.entity,
      kind: this.kind,
      supply: this.supply,
      range: this.range,
      pickVerb: this.pickVerb,
      dropVerb: this.dropVerb,
      throwVerb: this.throwVerb,
      throwable: this.throwable,
      heldScale: this.heldScale,
      returnSeconds: this.returnSeconds,
      pickEmote: emote === null ? '' : `${root}/${emote.file}`,
      pickHoldSeconds: emote?.holdSeconds ?? 0,
      ...(this.holdPose === 'none' ? {} : { holdPose: this.holdPose, holdEmote: `${root}/${HOLD_EMOTES[this.holdPose]}` })
    })
    if (isServer() || this.supply === 'look only') return
    declareInteractButtons(this.throwable ? 'throw' : undefined)
  }
}
