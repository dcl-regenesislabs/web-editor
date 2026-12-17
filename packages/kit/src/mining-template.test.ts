import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseRewards } from '../runtime-modules/pure/dailyRules'
import { fasterMs, parseUpgrades } from '../runtime-modules/pure/upgradeRules'
import { parsePrices } from '../runtime-modules/pure/walletRules'

// The Gold Mine example (#209): mine, sell, buy a better pickaxe, mine faster, claim the daily chest.
// It is set up from params alone, so what keeps the loop closed is that the params agree with each
// other; these read them the way the prefabs do.

const ROOT = path.resolve(__dirname, '../templates/mining')
const PREFABS = path.resolve(__dirname, '../prefabs')

interface Placed {
  name: string
  script: string
  params: Record<string, unknown>
  position: { x: number; y: number; z: number }
}

const read = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'))
const scene = read('scene.json') as { spawnPoints: Array<{ position: Vec; cameraTarget: Vec }> }
const composite = read('assets/scene/main.composite') as { components: Array<{ name: string; data: Record<string, { json: Record<string, unknown> }> }> }
type Vec = { x: number; y: number; z: number }

function component(name: string): Record<string, Record<string, unknown>> {
  const found = composite.components.find((c) => c.name === name)
  return Object.fromEntries(Object.entries(found?.data ?? {}).map(([id, value]) => [id, value.json]))
}

const placed: Placed[] = (() => {
  const names = component('core-schema::Name')
  const transforms = component('core::Transform')
  return Object.entries(component('asset-packs::Script'))
    .filter(([id]) => id !== '0')
    .map(([id, json]) => {
      const [row] = json.value as Array<{ path: string; layout: string }>
      const layout = JSON.parse(row.layout) as { params: Record<string, { value: unknown }> }
      return {
        name: (names[id] as { value: string }).value,
        script: row.path,
        params: Object.fromEntries(Object.entries(layout.params).map(([key, param]) => [key, param.value])),
        position: transforms[id].position as Vec
      }
    })
})()

const of = (script: string): Placed[] => placed.filter((p) => p.script.endsWith(`/scripts/${script}.ts`))
const key = (text: unknown): string => String(text).trim().toLowerCase()

describe('the Gold Mine template', () => {
  it('places every coin prefab, with one Wallet', () => {
    expect(of('wallet')).toHaveLength(1)
    expect(of('resource-node').length).toBeGreaterThanOrEqual(1)
    expect(of('sell-point')).toHaveLength(1)
    expect(of('shop')).toHaveLength(1)
    expect(of('daily-reward')).toHaveLength(1)
    expect(new Set(placed.map((p) => p.name)).size).toBe(placed.length)
  })

  it('points every Script row at a file it ships', () => {
    for (const p of placed) expect(fs.existsSync(path.join(ROOT, p.script)), p.script).toBe(true)
  })

  it('ships the kit prefabs themselves, which their update offer then keeps current', () => {
    for (const [folder, master] of [['wallet', 'wallet'], ['resource_node', 'resource-node'], ['sell_point', 'sell-point'], ['shop', 'shop'], ['daily_reward', 'daily-reward']]) {
      const id = (file: string): string => (JSON.parse(fs.readFileSync(file, 'utf8')) as { id: string }).id
      expect(id(path.join(ROOT, 'custom', folder, 'data.json')), folder).toBe(id(path.join(PREFABS, master, 'data.json')))
    }
  })

  it('closes the loop: the Sell Point buys what the rocks give', () => {
    const prices = parsePrices(String(of('sell-point')[0].params.prices))
    expect(prices.bad).toEqual([])
    for (const node of of('resource-node')) expect(prices.prices.has(key(node.params.kind)), node.name).toBe(true)
  })

  it('sells the upgrade the rocks name, and its first level costs a few trips', () => {
    const { upgrades, bad } = parseUpgrades(String(of('shop')[0].params.upgrades))
    expect(bad).toEqual([])
    const ore = parsePrices(String(of('sell-point')[0].params.prices)).prices.get(key(of('resource-node')[0].params.kind))
    for (const node of of('resource-node')) {
      const upgrade = upgrades.get(key(node.params.fasterWith))
      expect(upgrade, `${node.name} fasterWith`).toBeDefined()
      expect(upgrade!.prices.length).toBeGreaterThan(1)
      // what "mines faster" means here: each level shortens the swing
      const seconds = Number(node.params.seconds) * 1000
      expect(fasterMs(seconds, 1, Number(node.params.fasterPercent))).toBeLessThan(seconds)
      // reachable from the rocks alone, before the chest's first reward
      const trips = upgrade!.prices[0] / ore!.price
      expect(trips).toBeGreaterThanOrEqual(2)
      expect(trips).toBeLessThanOrEqual(Number(node.params.uses) * of('resource-node').length)
    }
  })

  it('ships the chest on a real day, not a playtest minute', () => {
    const chest = of('daily-reward')[0].params
    expect(chest.hours).toBe(24)
    expect(parseRewards(String(chest.rewards))).toEqual({ rewards: [50, 75, 100, 150, 200], bad: [] })
  })

  it('lays it out to read from the spawn: the rocks ahead, nothing on top of anything', () => {
    const [spawn] = scene.spawnPoints
    const look = { x: spawn.cameraTarget.x - spawn.position.x, z: spawn.cameraTarget.z - spawn.position.z }
    const degrees = (to: Vec): number => {
      const v = { x: to.x - spawn.position.x, z: to.z - spawn.position.z }
      const cos = (look.x * v.x + look.z * v.z) / (Math.hypot(look.x, look.z) * Math.hypot(v.x, v.z))
      return (Math.acos(cos) * 180) / Math.PI
    }
    for (const node of of('resource-node')) expect(degrees(node.position), node.name).toBeLessThan(20)
    for (const stand of [...of('sell-point'), ...of('shop'), ...of('daily-reward')]) expect(degrees(stand.position), stand.name).toBeLessThan(40)
    const inWorld = placed.filter((p) => !p.script.endsWith('/wallet.ts'))
    for (const [i, a] of inWorld.entries()) {
      for (const b of inWorld.slice(i + 1)) {
        // further apart than two interaction ranges, so one E never reaches two of them
        expect(Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z), `${a.name} / ${b.name}`).toBeGreaterThan(4)
      }
    }
  })
})
