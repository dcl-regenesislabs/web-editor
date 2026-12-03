import { describe, expect, it } from 'vitest'
import { SCRIPT_USE_CHECK_ID } from './scene-check-script-use'
import { check, composite, context, data, entityScripts, scriptComponent, scriptRow } from './scene-check-fixtures'

const GAME = 'src/scripts/MercadoGame.ts'
const HUD = 'src/scripts/MercadoHud.tsx'

const gameScript = `import { Entity } from '@dcl/sdk/ecs'
export const market = { orders: [] as string[] }
export class MercadoGame {
  constructor(public src: string, public entity: Entity, public rounds: number = 3) {}
  start(): void {}
}`
// reads the game's store, which runs none of the game
const hudScript = `import { Entity } from '@dcl/sdk/ecs'
import { market } from './MercadoGame'
export class MercadoHud {
  constructor(public src: string, public entity: Entity) {}
  start(): void { console.log(market.orders.length) }
}`

describe('a game script attached to nothing', () => {
  const run = check(SCRIPT_USE_CHECK_ID)
  const scripts = { [GAME]: gameScript, [HUD]: hudScript }

  it('blocks the game whose controller entity is gone, though its HUD still imports its store', () => {
    const found = run(context({ snapshot: { '512': entityScripts([scriptRow(HUD)]) }, scripts }))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ id: SCRIPT_USE_CHECK_ID, level: 'blocker', title: 'MercadoGame.ts runs on no entity' })
    expect(found[0].detail).toContain(`${GAME} is a script (it exports MercadoGame, built with (src, entity))`)
    expect(found[0].detail).toContain('Attach it to the entity that should run it')
  })

  it('says the same of a start() script', () => {
    const found = run(context({ scripts: { 'src/scripts/spin.ts': 'export function start(src: string, entity: Entity) {}' } }))
    expect(found.map((f) => f.title)).toEqual(['spin.ts runs on no entity'])
    expect(found[0].detail).toContain('it exports start()')
  })

  it.each([GAME, `./${GAME}`])('is quiet once an entity runs it as %s', (path) => {
    const snapshot = { '512': entityScripts([scriptRow(HUD)]), '513': entityScripts([scriptRow(path)]) }
    expect(run(context({ snapshot, scripts }))).toEqual([])
  })

  it('is quiet when a prefab folder runs it', () => {
    const prefab = { folder: 'custom/market', data: data({ id: 'market', name: 'Market' }), composite: composite([scriptComponent('0', [scriptRow(GAME)])]) }
    expect(run(context({ snapshot: { '512': entityScripts([scriptRow(HUD)]) }, prefabs: [prefab], scripts }))).toEqual([])
  })

  it.each([
    ['builds', 'const game = new MercadoGame(src, entity)'],
    ['extends', 'export class Night extends MercadoGame {}']
  ])('is quiet when another script %s its class', (_how, line) => {
    const found = run(context({ snapshot: { '512': entityScripts([scriptRow(HUD)]) }, scripts: { ...scripts, 'src/scripts/Night.ts': line } }))
    expect(found).toEqual([])
  })

  it('leaves alone a module no Script component can run, and scripts outside src/scripts', () => {
    const found = run(context({
      scripts: {
        'src/scripts/store.ts': 'export class Store { constructor(public name: string) {} }',
        'custom/market/scripts/stall.ts': gameScript
      }
    }))
    expect(found).toEqual([])
  })
})
