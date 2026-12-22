import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseScenario, toWorld } from './capture/scenario.mjs'

const worked = JSON.parse(readFileSync(new URL('./capture/scenarios/health-leaderboard.json', import.meta.url), 'utf8'))

describe('capture scenario', () => {
  it('reads the worked scenario the skill documents', () => {
    const { scene, steps } = parseScenario(worked)
    expect(scene).toEqual({ player: 'Host' })
    expect(steps.map((s) => s.action)).toEqual(['place', 'place', 'place', 'place', 'shot', 'play', 'waitFor', 'guest', 'aim', 'wait', 'shot', 'click', 'wait', 'shot'])
    expect(steps[2]).toEqual({ action: 'place', prefab: 'leaderboard', name: 'Kills Board', params: { title: 'Kills', display: '2D UI' } })
    expect(steps[6]).toEqual({ action: 'waitFor', hud: 'No scores yet', ms: 10_000 })
    expect(steps.at(-1)).toEqual({ action: 'shot', name: '3-guest-player', window: 'guest' })
  })

  it('reads the coins loop scenario (the Gold Mine template, placed step by step)', () => {
    const mining = JSON.parse(readFileSync(new URL('./capture/scenarios/coins-mining.json', import.meta.url), 'utf8'))
    const { steps } = parseScenario(mining)
    expect(steps.filter((s) => s.action === 'place').map((s) => s.prefab)).toEqual(['wallet', 'inventory', 'resource-node', 'resource-node', 'sell-point', 'shop', 'daily-reward'])
    expect(steps.at(-1)).toEqual({ action: 'shot', name: '9-torch-into-the-bag', window: 'host' })
  })

  it('reads the game screens scenario, which writes and attaches a script of its own', () => {
    const screens = JSON.parse(readFileSync(new URL('./capture/scenarios/game-screens.json', import.meta.url), 'utf8'))
    const { steps } = parseScenario(screens)
    const tools = steps.filter((s) => s.action === 'tool')
    expect(tools.map((s) => s.tool)).toEqual(['write_file', 'scene_request', 'scene_request'])
    expect(tools[0].args.path).toBe('src/scripts/ScreensDemo.tsx')
    expect(steps.filter((s) => s.action === 'shot').map((s) => s.name)).toEqual(['1-editor', '2-countdown', '3-dialog', '4-reward', '5-results', '6-leaderboard'])
  })

  it('runs any assistant tool by name, with its arguments', () => {
    expect(parseScenario({ steps: [{ tool: 'build' }] }).steps[0]).toEqual({ action: 'tool', tool: 'build', args: {} })
    expect(() => parseScenario({ steps: [{ tool: '' }] })).toThrow('tool (an assistant tool')
    expect(() => parseScenario({ steps: [{ tool: 'read_file', args: 'x' }] })).toThrow("args is an object of the tool's arguments")
  })

  it('defaults to a blank scene and a host called Host', () => {
    expect(parseScenario({ steps: [{ shot: 'a' }] }).scene).toEqual({ player: 'Host' })
  })

  it('refuses a starter: every new scene is Blank', () => {
    expect(() => parseScenario({ scene: { template: 'Blank' }, steps: [{ shot: 'a' }] })).toThrow('template is gone')
  })

  it('says which step is wrong and why', () => {
    expect(() => parseScenario({ steps: [{ play: true, stop: true }] })).toThrow('steps[0]: name exactly one of')
    expect(() => parseScenario({ steps: [{ click: [0.5, 2] }] })).toThrow('steps[0]: click takes [x, y]')
    expect(() => parseScenario({ steps: [{ key: 'Q' }] })).toThrow('key is one of E, F')
    expect(() => parseScenario({ steps: [{ shot: '../x' }] })).toThrow('a shot name is letters')
    expect(() => parseScenario({ steps: [{ shot: 'a' }, { shot: 'a' }] })).toThrow('two shots are called "a"')
    expect(() => parseScenario({ steps: [{ aim: { x: 1, y: 1, z: 1 }, window: 'guest' }] })).toThrow('aim turns the host player only')
  })

  it('refuses the guest window before a guest joined', () => {
    expect(() => parseScenario({ steps: [{ shot: 'a', window: 'guest' }, { guest: true }] })).toThrow('steps[0]: uses the guest window before')
    expect(parseScenario({ steps: [{ guest: true }, { shot: 'a', window: 'guest' }] }).steps[1].window).toBe('guest')
  })

  it('turns scene metres into world metres from the base parcel', () => {
    expect(toWorld({ x: 8, y: 1, z: 4 }, '0,0')).toEqual({ x: 8, y: 1, z: 4 })
    expect(toWorld({ x: 8, y: 1, z: 4 }, '-2,3')).toEqual({ x: -24, y: 1, z: 52 })
    expect(() => toWorld({ x: 0, y: 0, z: 0 }, 'nowhere')).toThrow('no readable base parcel')
  })
})
