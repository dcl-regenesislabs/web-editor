import { afterEach, describe, expect, it } from 'vitest'
import { getScriptTemplateClass } from '../../script/template'
import { SCRIPT_USE_CHECK_ID } from './scene-check-script-use'
import { playBlockingFindings, resetSceneChecksForTest, runSceneChecks, setSceneFindings } from './scene-checks'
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
  afterEach(() => resetSceneChecksForTest())

  it('blocks a build that wrote the game whose controller entity is gone, though its HUD still imports its store', () => {
    const found = run(context({ snapshot: { '512': entityScripts([scriptRow(HUD)]) }, scripts, written: [GAME] }))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ id: SCRIPT_USE_CHECK_ID, level: 'blocker', title: 'MercadoGame.ts runs on no entity' })
    expect(found[0].detail).toContain(`${GAME} is a script (it exports MercadoGame, built with (src, entity))`)
    // the assistant's tools cannot delete a file
    expect(found[0].detail).toMatch(/Attach it to the entity that should run it\.$/)
  })

  it('says the same of a start() script', () => {
    const found = run(context({ scripts: { 'src/scripts/spin.ts': 'export function start(src: string, entity: Entity) {}' } }))
    expect(found.map((f) => f.title)).toEqual(['spin.ts runs on no entity'])
    expect(found[0].detail).toContain('it exports start()')
  })

  it('only warns of a script the creator removed from its entity, so Play is not held, nor a build that did not write it', () => {
    const DOOR = 'src/scripts/DoorOpener.ts'
    const game = 'src/scripts/Game.ts'
    const removed = context({
      snapshot: { '512': entityScripts([scriptRow(game)]), '513': {} },
      scripts: { [game]: getScriptTemplateClass('Game'), [DOOR]: getScriptTemplateClass('DoorOpener') }
    })
    expect(run(removed).map((f) => [f.title, f.level])).toEqual([['DoorOpener.ts runs on no entity', 'warning']])
    setSceneFindings(runSceneChecks(removed))
    expect(playBlockingFindings()).toEqual([])
    expect(run({ ...removed, written: [game] }).map((f) => f.level)).toEqual(['warning'])
    expect(run({ ...removed, written: [`./${DOOR}`] }).map((f) => f.level)).toEqual(['blocker'])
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

  const scriptClass = (name: string) => `export class ${name} {\n  constructor(public src: string, public entity: Entity) {}\n}`
  it.each([
    ['imports its start()', 'src/scripts/music.ts', 'export function start(): void {}', "import { start as startMusic } from './music'\nstartMusic()"],
    ['builds the second class it exports', 'src/scripts/hud.ts', `export class HudState { score = 0 }\n${scriptClass('Hud')}`, "import { Hud } from './hud'\nnew Hud(src, entity)"],
    ['imports the function that builds its class', 'src/scripts/arrow.ts', `${scriptClass('Arrow')}\nexport function attachArrow(entity: Entity): Arrow { return new Arrow('', entity) }`,
      "import { attachArrow } from './arrow'\nattachArrow(entity)"],
    ['builds its class through a namespace import', 'src/scripts/hud.ts', scriptClass('Hud'), "import * as hud from './hud'\nnew hud.Hud(src, entity)"],
    ['calls its start() through a namespace import', 'src/scripts/music.ts', 'export function start(): void {}', "import * as music from './music'\nmusic.start()"],
    ['builds its class under another name', 'src/scripts/hud.ts', scriptClass('Hud'), "import { Hud as GameHud } from './hud'\nnew GameHud(src, entity)"]
  ])('is quiet when the game it runs in %s', (_how, path, text, use) => {
    const game = 'src/scripts/Game.ts'
    const found = run(context({
      snapshot: { '512': entityScripts([scriptRow(game)]) },
      scripts: { [game]: `${use}\n${scriptClass('Game')}`, [path]: text },
      written: [game, path]
    }))
    expect(found).toEqual([])
  })

  it('only warns of a class the game it runs in hands to a helper, which this check cannot follow', () => {
    const game = 'src/scripts/Game.ts'
    const found = run(context({
      snapshot: { '512': entityScripts([scriptRow(game)]) },
      scripts: { [game]: `import { Hud } from './hud'\nattach(Hud, entity)\n${scriptClass('Game')}`, 'src/scripts/hud.ts': scriptClass('Hud') },
      written: [game, 'src/scripts/hud.ts']
    }))
    expect(found.map((f) => [f.title, f.level])).toEqual([['hud.ts may run on no entity', 'warning']])
  })

  it.each([
    ['a long run of spaces after an import', `import${' '.repeat(3000)}`],
    ['thousands of imports with no from', 'import a '.repeat(40_000)],
    ['an import of the script whose braces never close', `import ${'{'.repeat(100_000)} from '../../../src/scripts/spin'`]
  ])('answers promptly beside a script holding %s', (_shape, text) => {
    const scripts = { 'src/scripts/spin.ts': 'export function start() {}', 'custom/crate/scripts/crate.ts': text }
    const start = performance.now()
    const found = run(context({ scripts }))
    expect(performance.now() - start).toBeLessThan(500)
    expect(found.map((f) => f.title)).toEqual(['spin.ts runs on no entity'])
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
