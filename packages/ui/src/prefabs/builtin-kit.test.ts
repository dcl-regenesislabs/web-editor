// Guards the Multiplayer Server kit prefabs. Same job as builtin.test.ts — which
// still runs every generic sweep over these folders — but the kit's per-prefab
// facts are couplings between prefabs, not just folder hygiene: the state key one
// writes and another reads, the message name one sends and another shows. Those
// live here so builtin.test.ts stays under the size ceiling and so a kit change
// has one obvious test to update.
import { describe, expect, it } from 'vitest'
import { getScriptParams } from '../script/parser'
import fs from 'node:fs'
import { PREFABS_ROOT, prefabFolders, readPrefabFile as read } from './builtin-fixtures'
import {
  ASSET_PATH_TOKEN,
  SCRIPT_COMPONENT,
  isRecord,
  parsePrefabComposite,
  parsePrefabData,
  prefabLayout,
  type PrefabComposite,
  type PrefabData
} from './format'

function data(folder: string): PrefabData {
  return parsePrefabData(read(`${folder}/data.json`), folder, 'fallback')
}

function composite(folder: string): PrefabComposite {
  return parsePrefabComposite(read(`${folder}/composite.json`), folder)
}

function scriptPath(folder: string, localId: string): unknown {
  const script = composite(folder).components.find((component) => component.name === SCRIPT_COMPONENT)
  const json = script?.data[localId]?.json
  const value = isRecord(json) && Array.isArray(json.value) ? json.value : []
  return isRecord(value[0]) ? value[0].path : undefined
}

// Every kit prefab answers the same four questions the same way; asserting them
// once keeps the per-prefab blocks about what makes each one different.
describe('the Multiplayer Server kit', () => {
  const KIT = [
    'collection-field', 'game-flow',
    'health-respawn',
    'announcer',
    'leaderboard',
    'spawner',
    'prop-hunt'
  ]
  // Moving a player is the only thing in the kit the runtime asks permission for.
  const PERMISSIONS: Record<string, string[]> = {
    'health-respawn': ['ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE'],
    'prop-hunt': ['ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE']
  }
  // The Spawner is the one kit prefab NOT behind the group tile and NOT gated on
  // the auth-server SDK: making something appear is the first thing a beginner
  // reaches for, so its card sits beside Trigger Zone where they are already
  // looking, and it spawns client-side on the pin every editor scene gets.
  const UNGROUPED = new Set(['spawner'])
  const CLIENT_SIDE = new Set(['spawner'])

  it('ships as builtin prefabs with stable ids and only the permissions it names', () => {
    const ids = KIT.map((folder) => data(folder).id)
    expect(new Set(ids).size).toBe(KIT.length)
    for (const folder of KIT) {
      const value = data(folder)
      expect(value.origin?.source, folder).toBe('builtin')
      expect(value.requiresSdk, folder).toBe(CLIENT_SIDE.has(folder) ? undefined : 'auth-server')
      expect(value.group, folder).toBe(UNGROUPED.has(folder) ? undefined : 'Multiplayer Server')
      expect(value.category, folder).toBe('custom')
      expect(value.requiredPermissions ?? [], folder).toEqual(PERMISSIONS[folder] ?? [])
    }
  })

  // `hidden` is the library's own flag (web/src/shell/prefab-library.ts): a kit prefab
  // carrying it would ship in the app but never appear on a card.
  it('offers every kit prefab in the library', () => {
    for (const folder of KIT) {
      expect((JSON.parse(read(`${folder}/data.json`)) as { hidden?: boolean }).hidden, folder).toBeUndefined()
    }
  })

  it('installs its entry script at priority 0 on its own root', () => {
    for (const folder of KIT) {
      const script = composite(folder).components.find((component) => component.name === SCRIPT_COMPONENT)
      const root = prefabLayout(composite(folder)).roots[0]
      const json = script?.data[root]?.json
      const value = isRecord(json) && Array.isArray(json.value) ? json.value : []
      const entry = isRecord(value[0]) ? value[0] : {}
      expect(entry.priority, folder).toBe(0)
      expect(String(entry.path).startsWith(`${ASSET_PATH_TOKEN}/scripts/`), folder).toBe(true)
    }
  })
})

describe('collection field', () => {
  it('keeps the non-blocking fallback model and entry script on the drop point', () => {
    const folder = 'collection-field'
    expect(scriptPath(folder, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/collection-field.ts`)
    const model = composite(folder).components.find(c => c.name === 'core::GltfContainer')
    expect(model?.data['0'].json).toMatchObject({
      src: `${ASSET_PATH_TOKEN}/token.glb`, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0
    })
  })
})

describe('the spawner', () => {
  const FOLDER = 'spawner'
  const { params, error } = getScriptParams(read(`${FOLDER}/scripts/spawner.ts`))

  it('is a single entity with no authored Transform — the drop point places it', () => {
    const layout = prefabLayout(composite(FOLDER))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    expect(layout.entities[0].transform).toBeUndefined()
  })

  it('ships a marker of its own, so a spawn point is visible while building', () => {
    const names = composite(FOLDER).components.map((component) => component.name)
    expect(names).toContain('core::MeshRenderer')
    expect(names).toContain('core::Material')
    expect(names).toContain('core::VisibilityComponent')
    expect(names).not.toContain('core::GltfContainer')
  })

  it('points at the spawner script with a layout stub placement fills in', () => {
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/spawner.ts`)
    const script = composite(FOLDER).components.find((component) => component.name === SCRIPT_COMPONENT)
    const json = script?.data['0']?.json
    const value = isRecord(json) && Array.isArray(json.value) ? json.value : []
    expect(isRecord(value[0]) && value[0].layout).toBe('{"params":{},"actions":[]}')
  })

  // The right-click gesture, the assistant's routing rule and the scene checks are
  // all written against these exact names — a rename that only lands in the script
  // silently stops the menu item pre-setting anything.
  it('exposes the seven settings the gesture and the guide are written against', () => {
    expect(error).toBeUndefined()
    // What sets the spot off is derived from where it sits — parented to
    // something, that something is the button or the zone — so there is no
    // clickable picker and no zone name. Spread and marker visibility are
    // automatic for the same reason. WHERE a copy lands is the one thing
    // placement cannot always say, so it alone is a setting.
    expect(Object.keys(params)).toEqual([
      'spawn',
      'when',
      'everySeconds',
      'hoverLabel',
      'atMostAtOnce',
      'disappearsAfter',
      'where'
    ])
    expect(params.spawn.type).toBe('prefab')
    expect(params.atMostAtOnce.value).toBe(1)
    expect(params.hoverLabel.value).toBe('Use')
  })

  // These three strings are the same wire: the layout stores them verbatim, and
  // 'custom spot' is the value the editor watches for to materialize the marker.
  it('offers the three spots in creator words, landing at the spawner', () => {
    expect(params.where.options).toEqual(['at this spawner', 'at the player', 'custom spot'])
    expect(params.where.value).toBe('at this spawner')
  })

  // These five strings ARE the wire between the dropdown, the menu item and the
  // prompt: the assistant writes one into a placePrefab request verbatim.
  it('offers the four triggers in creator words', () => {
    expect(params.when.options).toEqual([
      'when clicked',
      'when a player enters',
      'every few seconds',
      'when a script asks'
    ])
    expect(params.when.value).toBe('when clicked')
  })

  // Editor finding 4: a pool opened inside a carried runtime module is invisible
  // to the guarantee scan, and the prefab it copies reads "Not used yet" forever.
  it('opens its pool from the prefab script, where the guarantee scan can see it', () => {
    const source = read(`${FOLDER}/scripts/spawner.ts`)
    expect(source).toContain("openPool(this.spawn, 'seeded')")
  })
})

// The carry pair share one runtime module and meet only through it: a station
// refers to items by kind, a script to both by Name.
describe('the pickup item and the work station', () => {
  const CARRY = ['pickup-item', 'work-station']

  it('runs on the Multiplayer Server, needs no permission, and sits beside the other cards', () => {
    for (const folder of CARRY) {
      const value = data(folder)
      expect(value.requiresSdk, folder).toBe('auth-server')
      expect(value.requiredPermissions ?? [], folder).toEqual([])
      expect(value.group, folder).toBeUndefined()
      const source = read(`${folder}/scripts/${folder}.ts`)
      expect(source, folder).toContain("from '~runtime/carry'")
      // the buttons are declared in the runtime module, so a prefab that leaves F off never names it to the phone check
      expect(source, folder).toContain("declareInteractButtons(")
      expect(source, folder).not.toContain('IA_SECONDARY')
    }
    // E is the phone's main button for both; jump stays, since declaring hides every undeclared button
    const prompt = read('../runtime-modules/interactPrompt.ts')
    expect(prompt).toContain('declareTouchButtons(buttons, { main: InputAction.IA_PRIMARY })')
    expect(prompt).toContain("{ action: InputAction.IA_JUMP, icon: actionIcon('jump') }")
  })

  it('is one entity whose own model is the look a hand, a station and the floor copy', () => {
    const layout = prefabLayout(composite('pickup-item'))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    const names = composite('pickup-item').components.map((component) => component.name)
    expect(names).toContain('core::MeshRenderer')
    expect(names).toContain('core::Material')
    expect(scriptPath('pickup-item', '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/pickup-item.ts`)
  })

  it('exposes the item settings its guide is written against', () => {
    const { params, error } = getScriptParams(read('pickup-item/scripts/pickup-item.ts'))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual([
      'kind', 'supply', 'pickVerb', 'dropVerb', 'throwable', 'throwVerb', 'range', 'heldScale', 'returnSeconds', 'pickAnimation'
    ])
    expect(params.supply.options).toEqual(['one item', 'endless', 'look only'])
    expect(params.pickAnimation.options).toEqual(['none', 'from a table', 'from the floor'])
    expect(params.pickAnimation.value).toBe('none')
    expect(params.supply.value).toBe('one item')
    expect(params.pickVerb.value).toBe('Pick up')
  })

  it('ships every pick animation its script names, as an emote the engine plays', () => {
    const script = read('pickup-item/scripts/pickup-item.ts')
    const files = [...script.matchAll(/'(emotes\/[^']+)'/g)].map((m) => m[1])
    expect(files).toEqual(['emotes/Pickup_Table_emote.glb', 'emotes/Pickup_Floor_emote.glb'])
    for (const file of files) {
      const bytes = fs.readFileSync(new URL(`pickup-item/${file}`, PREFABS_ROOT))
      const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString()) as { animations: Array<{ name: string }> }
      expect(json.animations.map((a) => a.name)).toEqual([`${file.replace(/^emotes\//, '').replace(/_emote\.glb$/, '')}_Avatar`])
      expect(bytes.length).toBeLessThan(3 * 1024 * 1024)
    }
  })

  it('keeps the station script on the root and its solid look on a child', () => {
    const layout = prefabLayout(composite('work-station'))
    expect(layout.roots).toEqual(['512'])
    expect(scriptPath('work-station', '512')).toBe(`${ASSET_PATH_TOKEN}/scripts/work-station.ts`)
    const top = composite('work-station').components.filter((component) => component.data['513'] !== undefined).map((component) => component.name)
    expect(top).toEqual(expect.arrayContaining(['core::Transform', 'core::MeshRenderer', 'core::MeshCollider', 'core::Material']))
  })

  it('exposes the station settings its guide is written against', () => {
    const { params, error } = getScriptParams(read('work-station/scripts/work-station.ts'))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual([
      'mode', 'turns', 'seconds', 'accepts', 'combines', 'putVerb', 'takeVerb', 'workVerb', 'range', 'itemHeight', 'workAnimation', 'workClip', 'faceWork'
    ])
    expect(params.mode.options).toEqual(['counter', 'hold to work', 'timed'])
    expect(params.mode.value).toBe('counter')
    expect(params.workAnimation.options).toEqual(['none', 'chop', 'stir'])
    expect(params.workAnimation.value).toBe('none')
    expect(params.workClip.value).toBe('')
    expect(params.faceWork.value).toBe(false)
  })
})

// One bag per player, kept by the server and saved with the player's data. On
// desktop the cursor is captured for the camera, so the bag opens from a key
// and frees the cursor while its window is open.
describe('the inventory', () => {
  const FOLDER = 'inventory'

  it('runs on the Multiplayer Server, needs no permission, and opens from a key as well as a click', () => {
    const value = data(FOLDER)
    expect(value.requiresSdk).toBe('auth-server')
    expect(value.requiredPermissions ?? []).toEqual([])
    expect(value.group).toBeUndefined()
    const source = read(`${FOLDER}/scripts/${FOLDER}.ts`)
    expect(source).toContain("from '~runtime/inventory'")
    expect(source).toContain("from '~runtime/inventoryHud'")
    const hud = read('../runtime-modules/inventoryHud.tsx')
    expect(hud).toContain('InputAction.IA_ACTION_3')
    expect(hud).toContain("actionIcon('bag')")
    expect(hud).toContain('isPointerLocked: false')
  })

  // The kit's modal draws its children only in the height it is told, and scene UI does not scroll.
  it('draws the bag in the kit\'s modal, fitted, with pages for what does not fit', () => {
    const hud = read('../runtime-modules/inventoryHud.tsx')
    expect(hud).toMatch(/<DclModal id="inventory".*contentHeight=\{layout\.content\}/)
    expect(hud).toContain("from './dclKit'")
    expect(hud).toContain('bagWindowLayout(')
    expect(hud).toContain('id="inventory-next"')
  })

  // Take puts an item in the hand through carry; a scene with only an Inventory places nothing else that starts it.
  it('starts carrying on its own, with no Pickup Item, Work Station or Resource Node in the scene', () => {
    const inventory = read('../runtime-modules/inventory.ts')
    expect(inventory).toMatch(/import \{[^}]*\bensureCarry\b[^}]*\} from '\.\/carry'/)
    expect(inventory).toContain('ensureCarry()')
  })

  it('is one entity with no look of its own', () => {
    const layout = prefabLayout(composite(FOLDER))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    const names = composite(FOLDER).components.map((component) => component.name)
    expect(names).toEqual(['core-schema::Name', 'asset-packs::Script'])
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/inventory.ts`)
  })

  it('exposes the bag settings its guide is written against', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/inventory.ts`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual([
      'slots', 'stackSize', 'accepts', 'keepBetweenVisits', 'emptyEachRound',
      'title', 'storeVerb', 'takeVerb', 'emptyText', 'fullText', 'handsFullText', 'emptyHandsText'
    ])
    expect(params.slots.value).toBe(8)
    expect(params.stackSize.value).toBe(99)
    expect(params.keepBetweenVisits.value).toBe(true)
    expect(params.emptyEachRound.value).toBe(false)
  })
})

// Every player's money, kept by the server and saved with the player's data; the chip on screen is the Wallet's.
describe('the wallet', () => {
  const FOLDER = 'wallet'

  it('runs on the Multiplayer Server, needs no permission, and draws its money with the Decentraland UI kit', () => {
    const value = data(FOLDER)
    expect(value.requiresSdk).toBe('auth-server')
    expect(value.requiredPermissions ?? []).toEqual([])
    const source = read(`${FOLDER}/scripts/${FOLDER}.ts`)
    expect(source).toContain("from '~runtime/wallet'")
    expect(source).toContain("from '~runtime/walletHud'")
    const hud = read('../runtime-modules/walletHud.tsx')
    expect(hud).toMatch(/import \{[^}]*\bdclKitPalette\b[^}]*\} from '\.\/dclKit'/)
    expect(hud).toContain('showDclToast(')
    expect(hud).toContain("const ID = 'wallet-money'")
  })

  it('is one entity with no look of its own', () => {
    const layout = prefabLayout(composite(FOLDER))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    expect(composite(FOLDER).components.map((component) => component.name)).toEqual(['core-schema::Name', 'asset-packs::Script'])
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/wallet.ts`)
  })

  it('exposes the wallet settings its guide is written against', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/wallet.ts`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual(['currency', 'startingAmount', 'keepBetweenVisits', 'resetEachRound', 'showOnScreen', 'label'])
    expect(params.currency.value).toBe('Coins')
    expect(params.startingAmount.value).toBe(0)
    expect(params.keepBetweenVisits.value).toBe(true)
    expect(params.resetEachRound.value).toBe(false)
  })
})

// A counter that buys the held item: a Work Station in counter mode that empties itself and pays into the Wallet.
describe('the sell point', () => {
  const FOLDER = 'sell-point'

  it('runs on the Multiplayer Server, needs no permission, and pays through the wallet', () => {
    const value = data(FOLDER)
    expect(value.requiresSdk).toBe('auth-server')
    expect(value.requiredPermissions ?? []).toEqual([])
    const source = read(`${FOLDER}/scripts/${FOLDER}.ts`)
    expect(source).toContain("from '~runtime/carry'")
    expect(source).toContain("from '~runtime/wallet'")
    expect(source).toContain("mode: 'counter'")
  })

  it('is one entity: the stall model and its script', () => {
    const layout = prefabLayout(composite(FOLDER))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    expect(composite(FOLDER).components.map((component) => component.name))
      .toEqual(['core-schema::Name', 'core::Transform', 'core::GltfContainer', 'asset-packs::Script'])
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/sell-point.ts`)
  })

  it('exposes the settings its guide is written against, buying gold ore by default', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/sell-point.ts`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual(['prices', 'currency', 'sellVerb', 'takeVerb', 'range'])
    expect(params.prices.value).toBe('Gold Ore > 10')
    expect(params.currency.value).toBe('')
  })
})

// A stand that sells items for the Wallet's money, in a window drawn with the Decentraland UI kit.
describe('the shop', () => {
  const FOLDER = 'shop'

  it('runs on the Multiplayer Server, needs no permission, and sells through the shop module', () => {
    const value = data(FOLDER)
    expect(value.requiresSdk).toBe('auth-server')
    expect(value.requiredPermissions ?? []).toEqual([])
    const source = read(`${FOLDER}/scripts/${FOLDER}.ts`)
    expect(source).toContain("from '~runtime/shop'")
    expect(source).toContain("from '~runtime/shopHud'")
    expect(source).toContain('declareInteractButtons(')
    expect(read('../runtime-modules/shopHud.tsx')).toContain("from './dclKit'")
  })

  it('is one entity: the stand model and its script', () => {
    const layout = prefabLayout(composite(FOLDER))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    expect(composite(FOLDER).components.map((component) => component.name))
      .toEqual(['core-schema::Name', 'core::Transform', 'core::GltfContainer', 'asset-packs::Script'])
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/shop.ts`)
  })

  it('exposes the settings its guide is written against, selling a pickaxe and a torch by default', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/shop.ts`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual(['items', 'models', 'upgrades', 'currency', 'title', 'openVerb', 'buyVerb', 'upgradeVerb', 'notEnoughText', 'fullText',
      'cannotBuyText', 'maxText', 'levelText', 'range'])
    expect(params.upgrades.value).toBe('')
    expect(params.models.value).toBe('Torch > models/torch.glb, Iron Pickaxe > models/pickaxe.glb')
    expect(params.items.value).toBe('Iron Pickaxe > 50, Torch > 5')
    expect(params.currency.value).toBe('')
  })
})

// A chest that pays each player once a day into their Wallet, more for each day in a row.
describe('the daily reward', () => {
  const FOLDER = 'daily-reward'

  it('runs on the Multiplayer Server, needs no permission, and pays through the daily reward module', () => {
    const value = data(FOLDER)
    expect(value.requiresSdk).toBe('auth-server')
    expect(value.requiredPermissions ?? []).toEqual([])
    const source = read(`${FOLDER}/scripts/${FOLDER}.ts`)
    expect(source).toContain("from '~runtime/dailyReward'")
    expect(source).toContain('declareInteractButtons(')
  })

  it('is one entity: the chest model and its script', () => {
    const layout = prefabLayout(composite(FOLDER))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    expect(composite(FOLDER).components.map((component) => component.name))
      .toEqual(['core-schema::Name', 'core::Transform', 'core::GltfContainer', 'asset-packs::Script'])
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/daily-reward.ts`)
  })

  it('exposes the settings its guide is written against, a five-day streak every 24 hours by default', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/daily-reward.ts`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual(['rewards', 'currency', 'hours', 'claimVerb', 'readyText', 'waitText', 'claimedText', 'notNowText', 'range'])
    expect(params.rewards.value).toBe('50 / 75 / 100 / 150 / 200')
    expect(params.hours.value).toBe(24)
    expect(params.currency.value).toBe('')
  })
})

// A node hands its kind to the carry module, so what it gives is an ordinary
// carried item a station or a script already knows how to use.
describe('the resource node', () => {
  const FOLDER = 'resource-node'

  // The permissions are for turning the gatherer to the node (movePlayerTo) and the swing and take emotes.
  it('runs on the Multiplayer Server, may turn the player and play emotes, and sits beside the carry cards', () => {
    const value = data(FOLDER)
    expect(value.requiresSdk).toBe('auth-server')
    expect(value.requiredPermissions).toEqual(['ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE', 'ALLOW_TO_TRIGGER_AVATAR_EMOTE'])
    expect(value.group).toBeUndefined()
    const source = read(`${FOLDER}/scripts/${FOLDER}.ts`)
    expect(source).toContain("from '~runtime/harvest'")
    expect(source).toContain('declareInteractButtons(')
    expect(source).not.toContain('IA_SECONDARY')
    expect(read('../runtime-modules/harvest.ts')).toContain("from './carry'")
  })

  // A scene with only Resource Nodes places no Pickup Item or Work Station, the two that used to start carrying on
  // the client. The node starts it itself, or a gathered item is held on the server and never drawn or dropped.
  it('starts carrying on its own, with no Pickup Item or Work Station in the scene', () => {
    const harvest = read('../runtime-modules/harvest.ts')
    expect(harvest).toMatch(/import \{[^}]*\bensureCarry\b[^}]*\} from '\.\/carry'/)
    expect(harvest).toContain('ensureCarry()')
    expect(read('../runtime-modules/carry.ts')).toContain('export function ensureCarry(')
  })

  it('is one solid entity whose own model is what empties and comes back', () => {
    const layout = prefabLayout(composite(FOLDER))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    const components = composite(FOLDER).components
    expect(components.map((component) => component.name)).toEqual(['core-schema::Name', 'core::Transform', 'core::GltfContainer', 'asset-packs::Script'])
    // the rock is what players bump into and point at, so its visible meshes collide
    const gltf = components.find((component) => component.name === 'core::GltfContainer')?.data['0'].json as Record<string, unknown>
    expect(gltf).toEqual({ src: `${ASSET_PATH_TOKEN}/models/rock.glb`, visibleMeshesCollisionMask: 3, invisibleMeshesCollisionMask: 0 })
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/resource-node.ts`)
  })

  it('exposes the node settings its guide is written against', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/resource-node.ts`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual([
      'kind', 'gatherVerb', 'seconds', 'uses', 'respawnSeconds', 'whenEmpty', 'emptyText', 'emptyRoundText', 'range', 'barHeight',
      'heldModel', 'tool', 'swingEmote', 'takeEmote', 'hitSound', 'doneSound', 'chipColor', 'fasterWith', 'fasterPercent'
    ])
    expect(params.fasterWith.value).toBe('')
    expect(params.kind.value).toBe('Gold Ore')
    expect(params.gatherVerb.value).toBe('Mine')
    expect(params.uses.value).toBe(3)
    expect(params.whenEmpty.options).toEqual(['show timer', 'hide'])
    expect(params.whenEmpty.value).toBe('show timer')
    expect(params.emptyText.value).toBe('Back in {time}')
  })

  // The defaults are files in the prefab's own folder; a renamed or missing one fails silently in the scene.
  it('ships every file its gathering defaults name', () => {
    const { params } = getScriptParams(read(`${FOLDER}/scripts/resource-node.ts`))
    for (const name of ['heldModel', 'tool', 'swingEmote', 'takeEmote', 'hitSound', 'doneSound']) {
      const file = params[name].value
      expect(typeof file).toBe('string')
      expect(fs.existsSync(new URL(`${FOLDER}/${String(file)}`, PREFABS_ROOT)), `${name}: ${String(file)}`).toBe(true)
    }
  })
})

// One message per Window, drawn client-side in the Explorer HUD's look. It must
// not pull in the game module: that needs the Multiplayer Server SDK, and a
// window needs no server.
describe('the window', () => {
  const FOLDER = 'window'

  it('runs on each client with no server and no permission, beside the UI Theme', () => {
    const value = data(FOLDER)
    expect(value.requiresSdk).toBeUndefined()
    expect(value.requiredPermissions ?? []).toEqual([])
    expect(value.group).toBe('Scene UI')
    const source = read(`${FOLDER}/scripts/${FOLDER}.ts`)
    expect(source).toContain("from '~runtime/screenWindow'")
    const module = read('../runtime-modules/screenWindow.tsx')
    expect(module).not.toContain("from './game'")
    expect(module).toContain("from './dclKit'")
    expect(module).toContain('isPointerLocked: false')
  })

  it('is one entity with no look of its own', () => {
    const layout = prefabLayout(composite(FOLDER))
    expect(layout.entities.map((entity) => entity.localId)).toEqual(['0'])
    const names = composite(FOLDER).components.map((component) => component.name)
    expect(names).toEqual(['core-schema::Name', 'asset-packs::Script'])
    expect(scriptPath(FOLDER, '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/window.ts`)
  })

  it('exposes the window settings its guide is written against', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/window.ts`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual([
      'title', 'text', 'image', 'size', 'opens', 'zone', 'closeOnLeave', 'showClose', 'buttons'
    ])
    expect(params.size.options).toEqual(['small', 'medium', 'large'])
    expect(params.opens.options).toEqual(['when the scene starts', 'when a player enters a zone', 'from a script'])
    expect(params.opens.value).toBe('when the scene starts')
    expect(params.buttons.type).toBe('array')
    expect(params.buttons.value).toEqual([{ label: 'OK', does: 'close', window: '' }])
  })

  // A window shows one text and up to three buttons: a result is one when a script can set its text in play, a shop
  // never is. The guide, the catalogue tags and the runtime have to agree, or the assistant follows whichever it read.
  it('offers results with text set in play, and never a shop', () => {
    const guide = read(`${FOLDER}/ai.md`)
    expect(guide).toContain('setWindowText')
    expect(guide).not.toMatch(/shop or quest offer/i)
    expect(data(FOLDER).tags ?? []).not.toContain('shop')
    expect(read('../runtime-modules/screenWindow.tsx')).toContain('export function setWindowText(')
  })

  // The UI Theme's guide is read for any custom UI: it must not send a dialog or a result back to a hand-built window.
  it('is where the UI Theme guide sends messages and results', () => {
    const theme = read('ui-theme/ai.md')
    expect(theme).not.toMatch(/\((?:[^)]*\b(?:dialog|results)\b[^)]*)\) from `~runtime\/uiWindow`/)
    expect(theme).toMatch(/Window prefab/)
  })
})

// Which built-ins say how a creator drives them, and which say nothing.
//
// The complaint that produced the field: an Announcer offers hold seconds and
// font size, and the game.broadcast that makes it speak lives only in ai.md,
// which the assistant reads and the creator does not. So the code line each of
// these ships is the SAME verb its guide teaches — a hint that drifts from the
// guide is worse than none, because a creator copies it.
describe('the line a placed item says it is driven by', () => {
  const DRIVEN: Record<string, string> = {
    'trigger-zone': 'onZone(',
    'health-respawn': 'damage('
  }
  // Placed and it runs: nothing to drive, so nothing to say. A row here would be
  // an empty row on every one of these cards. Furniture is the bulk of it — you
  // sit on a chair; there is no line to write.
  const SELF_DRIVING = [
    'run-progress', 'task-point', 'ambient-particles', 'motion-path', 'announcer', 'ui-theme', 'window', 'camera-rig', 'pickup-item', 'work-station', 'inventory',
    'resource-node', 'wallet', 'sell-point', 'shop', 'daily-reward',
    'collection-field', 'game-flow', 'server-clock', 'leaderboard', 'spawner', 'enemies', 'admin-tools', 'video-screen',
    'black-chair', 'classic-bench', 'classic-bench-armrests', 'classroom-chair', 'court-chair',
    'curved-couch', 'high-stool', 'large-couch', 'loveseat', 'modern-sofa', 'outdoor-chair',
    'rustic-bench', 'rustic-round-stool', 'rustic-square-stool', 'simple-chair', 'sit-spot',
    'sit-spot-edge', 'small-couch', 'steampunk-bench', 'steampunk-chair', 'tall-stool',
    'wooden-chair', 'wooden-chair-armrests', 'sea', 'landscape-ocean', 'island', 'sky', 'prop-hunt'
  ]

  it('names the same verb the prefab’s guide teaches', () => {
    for (const [folder, verb] of Object.entries(DRIVEN)) {
      const drive = data(folder).drivenBy
      expect(drive, folder).toBeDefined()
      expect(drive?.code, folder).toContain(verb)
      expect(read(`${folder}/ai.md`), folder).toContain(verb)
    }
  })

  it('says nothing for an item that drives itself', () => {
    for (const folder of SELF_DRIVING) expect(data(folder).drivenBy, folder).toBeUndefined()
  })

  // The two lists above were a whitelist covering 9 of 32 folders, so a prefab
  // added tomorrow could ship with no tip and nothing would ask. Every folder
  // that renders a Script card must be a deliberate yes or a deliberate no.
  it('leaves no prefab undecided', () => {
    const decided = new Set([...Object.keys(DRIVEN), ...SELF_DRIVING])
    const undecided = prefabFolders().filter((folder) => {
      if (decided.has(folder)) return false
      return composite(folder).components.some((component) => component.name === SCRIPT_COMPONENT)
    })
    expect(undecided, 'add each to DRIVEN with its line, or to SELF_DRIVING').toEqual([])
  })

  // Every one of these strings is creator-facing, and the kit's vocabulary is
  // fixed: "client", "the server", "player", "Script" — never "behavior", never
  // "the game" as the thing that acts, never "the AI".
  it('keeps the kit’s vocabulary', () => {
    for (const folder of Object.keys(DRIVEN)) {
      const drive = data(folder).drivenBy
      const prose = `${drive?.rule ?? ''} ${drive?.next ?? ''}`
      expect(prose, folder).not.toMatch(/behaviou?rs?\b|authoritative|\bthe AI\b|\bscreens?\b/i)
      expect(prose.trim().length, folder).toBeGreaterThan(40)
    }
  })
})


it('ships Task Point as a configurable, server-backed action on a single root', () => {
  expect(data('task-point').requiresSdk).toBe('auth-server')
  expect(scriptPath('task-point', '0')).toBe(`${ASSET_PATH_TOKEN}/scripts/task-point.ts`)
  const { params, error } = getScriptParams(read('task-point/scripts/task-point.ts'))
  expect(error).toBeUndefined()
  expect(params.shared.value).toBe(false)
  expect(params.once.value).toBe(true)
  expect(params.spend.value).toBe(false)
  expect(params.after.value).toBe('')
  expect(params.choice.value).toBe('')
  expect(params.finish.value).toBe(false)
})
