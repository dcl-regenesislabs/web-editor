import { expect, it, vi } from 'vitest'
import { createModelBuilds, type ModelWriter } from './model-builds.ts'
import { WEB_ASSISTANT_PROMPT } from './prompt.ts'
import { backgroundModules, MODULE_PROMPT, moduleTool } from './module-writer.ts'
import { writerGuidance, type Guidance } from './gameplay.ts'
import { createSkillsComponent } from '../adapters/skills.ts'
import type { RecordedDesign } from './game-plan.ts'
import { playDirection } from './play-design.ts'
import { reviewMarks } from './matching.ts'

it('keeps the round key under runtime control for both coordinator and script writers', () => {
  for (const prompt of [WEB_ASSISTANT_PROMPT, MODULE_PROMPT]) {
    expect(prompt).toContain('game.state.round is reserved')
    expect(prompt).toContain('game.newRound()')
  }
})

it('defaults both the coordinator and script writer to native interaction feedback', () => {
  for (const prompt of [WEB_ASSISTANT_PROMPT, MODULE_PROMPT]) {
    expect(prompt).toContain('pointerEventsSystem.onPointerDown')
    expect(prompt).toContain('showHighlight:true')
    expect(prompt).toContain('reuse its existing collider')
    expect(prompt).toContain('Never draw action prompts with TextShape')
    expect(prompt).not.toContain('only for deliberate aiming')
  }
})

const usage = { cost: 0.02, input: 10, output: 100, cacheRead: 1, cacheWrite: 0 }

it('assigns restart movement to one client writer and uses public player imports', () => {
  expect(MODULE_PROMPT).toContain('@dcl/sdk/players')
  expect(MODULE_PROMPT).toContain('movePlayerTo')
  expect(MODULE_PROMPT).toContain('~system/RestrictedActions')
  expect(MODULE_PROMPT).toContain('accepted restart')
})
const files = ['Rules', 'Effects', 'Screen'].map(name => ({
  path: 'src/scripts/' + name + '.ts', job: name, runtime: ['game.ts']
}))
const contract = 'One owner for each event'
const design = () => ({ text: 'A festival controlled by the tides', look: 'brass', place: 'beach' })

function setup(write: ModelWriter, guidance?: Guidance, plan: RecordedDesign = design()) {
  const project = new Map([['src/scripts/Effects.ts', 'original']])
  const call = vi.fn(async (tool: string, args: Record<string, unknown>) => {
    if (tool === 'read_file' && typeof args.path === 'string') {
      return JSON.stringify({ content: args.path.includes('/runtime/') ? 'runtime source' : project.get(args.path) ?? null })
    }
    if (tool !== 'write_file' || typeof args.path !== 'string' || typeof args.content !== 'string' ||
      args.revision !== null || project.has(args.path)) throw Error('File conflict')
    project.set(args.path, args.content)
    return JSON.stringify({ created: true })
  })
  const builds = createModelBuilds({ write, call, atOnce: 2 })
  const tool = moduleTool({ write, call, design: () => plan, guidance, slot: builds.slot, charge: builds.charge })
  const run = (entries: unknown[], signal?: AbortSignal) =>
    tool.execute('test', { contract, files: entries }, signal, undefined, {} as never)
  return { call, project, builds, run, tool }
}

it('shares references, obeys writer concurrency, accounts for usage and keeps existing edits', async () => {
  let active = 0
  let peak = 0
  const { project, call, builds, run } = setup(async turns => {
    const prompt = JSON.parse(turns[0].text)
    expect(prompt).toMatchObject({ contract, design: design().text, runtime: [{ name: 'game.ts', source: 'runtime source' }] })
    peak = Math.max(peak, ++active)
    await new Promise(resolve => setTimeout(resolve, 2))
    active--
    return { text: '```ts\nexport function update() {}\n```', usage }
  })
  const result = await run(files)
  expect(peak).toBe(2)
  expect(project.get(files[0].path)).toBe('export function update() {}')
  expect(project.get(files[1].path)).toBe('original')
  expect(project.get(files[2].path)).toBe('export function update() {}')
  expect(call.mock.calls.filter(([name]) => name === 'read_file')).toHaveLength(1)
  expect(JSON.stringify(result.content)).toContain('File conflict')
  expect(builds.takeUsage()).toMatchObject({ output: 300, calls: 3 })
})

it('refuses invalid or conflicting paths before writing', async () => {
  const { call, run } = setup(async () => ({ text: '', usage }))
  for (const patch of [{ path: 'src/scripts/Rules.tsx' }, { path: '../x.ts' }, { runtime: ['../file.ts'] }, { path: 'src/scripts/runtime/Other.ts' }]) {
    await expect(run([files[0], { ...files[1], ...patch }])).rejects.toThrow()
  }
  expect(call).not.toHaveBeenCalled()
})

it('stops pending writes on cancellation and releases the writer slots', async () => {
  const controller = new AbortController()
  const { project, builds, run } = setup(async () => {
    controller.abort()
    return { text: 'export const a = 1', usage }
  })
  await expect(run(files, controller.signal)).rejects.toThrow()
  expect(project.size).toBe(1)
  const signal = new AbortController().signal
  const slots = await Promise.all([builds.slot(signal), builds.slot(signal)])
  for (const slot of slots) slot.release()
})

function deferred() {
  let resolve = () => {}
  const promise = new Promise<void>(done => { resolve = done })
  return { promise, resolve }
}

const split = { ...files[0], split: true }
const server = 'src/scripts/RulesServer.ts'
const client = 'src/scripts/RulesClient.ts'

const hud = { path: 'src/scripts/ShiftHud.tsx', job: 'Current shift', mountHud: 'mountShiftHud' }

it.each([false, true])('routes shared movement and race gates to the responsible scripts (split %s)', async divided => {
  const seen = new Map<string, { assignment: string; sweepRule?: string; runtime: { name: string }[] }>()
  const { run } = setup(async turns => {
    const payload = JSON.parse(turns[0].text)
    seen.set(payload.writeOnly, payload)
    return { text: 'export const entry = true', usage }
  }, undefined, { ...design(), moments: [
    { kind: 'route', race: true, owner: split.path, outcome: 'Earn an escape' },
    { kind: 'encounter', sweep: true, owner: split.path, outcome: 'Wall crosses the course' }
  ] })
  await run([{ ...split, split: divided }, { path: hud.path, job: hud.job }])
  const onServer = seen.get(divided ? server : split.path)
  const onClient = seen.get(divided ? client : split.path)
  expect(onServer?.assignment).toContain('raceRound(invited')
  expect(onServer?.assignment).toContain('gateId')
  expect(onServer?.assignment).toContain('endsAt')
  expect(onServer?.assignment).toContain('expired')
  expect(onServer?.runtime.map(r => r.name)).toContain('pure/raceRound.ts')
  expect(onClient?.assignment).toContain('roundTransfer()')
  for (const writer of [onClient, onServer]) {
    expect(writer?.runtime.map(r => r.name)).toContain('pure/sweep.ts')
    expect(writer?.sweepRule).toContain('hits(game.positionOf(player))')
  }
  expect(seen.get(hud.path)?.runtime.map(r => r.name)).toEqual(['pure/sweep.ts'])
  expect(seen.get(hud.path)?.sweepRule).toContain('game.state.sweep')
  expect(seen.get(hud.path)?.sweepRule).not.toContain('warning(feet)')
})

it('shares one live sweep reference across the server, client and mounted HUD', async () => {
  const seen = new Map<string, string>()
  const { run, call } = setup(async turns => {
    const payload = JSON.parse(turns[0].text)
    seen.set(payload.writeOnly, payload.sweepRule)
    return { text: 'export const entry = true', usage }
  }, undefined, { ...design(), moments: [{ kind: 'weather', sweep: true, outcome: 'A wave approaches' }] })
  const original = call.getMockImplementation()!
  call.mockImplementation((tool, args) => args.path === 'src/scripts/runtime/pure/sweep.ts'
    ? Promise.resolve(JSON.stringify({ content: 'export function readSweep(raw: unknown) {}\nfunction warning(feet: Vec3) {}' }))
    : original(tool, args))
  await run([split, hud])
  expect(call.mock.calls.filter(([, args]) => args.path === 'src/scripts/runtime/pure/sweep.ts')).toHaveLength(1)
  expect(seen.get(server)).toContain('hits(game.positionOf(player))')
  for (const path of [client, hud.path]) {
    expect(seen.get(path)).toContain('sweepAt(readSweep(game.state.sweep), game.now())')
    expect(seen.get(path)).toContain('front?.warning(feet)')
  }
  expect(seen.get(hud.path)).not.toContain('hits(')
})

it('shares trap poses across both sides and routes settlement to the server only', async () => {
  const seen = new Map<string, { assignment: string; trapRule?: string }>()
  const { run, call } = setup(async turns => {
    const payload = JSON.parse(turns[0].text)
    seen.set(payload.writeOnly, payload)
    return { text: 'export const entry = true', usage }
  }, undefined, { ...design(), moments: [
    { kind: 'encounter', trap: 'jet', outcome: 'Dodge a burst' },
    { kind: 'route', race: true, outcome: 'Earn a time bonus' }
  ] })
  const original = call.getMockImplementation()!
  call.mockImplementation((tool, args) => {
    if (args.path === 'src/scripts/runtime/pure/trap.ts') return Promise.resolve(JSON.stringify({ content: 'export function trapAt() {}\nexport function trapContacts() {}' }))
    if (args.path === 'src/scripts/runtime/pure/raceRound.ts') return Promise.resolve(JSON.stringify({ content: 'takeStandings() {} recoveryOf(player, now) {}' }))
    return original(tool, args)
  })
  await run([split, hud])
  expect(seen.get(server)?.assignment).toContain('takeStandings()')
  expect(seen.get(server)?.assignment).toContain('race.recoveryOf(player, game.now())')
  expect(seen.get(client)?.assignment).not.toContain('recoveryOf(')
  expect(seen.get(client)?.assignment).not.toContain('takeStandings()')
  expect(seen.get(server)?.trapRule).toContain('trapAt(t, game.now())')
  expect(seen.get(server)?.trapRule).toContain('trapContacts(traps, game.now()')
  expect(seen.get(server)?.trapRule).toContain('keeps the attempt clock')
  expect(seen.get(client)?.trapRule).toEqual(seen.get(server)?.trapRule)
  expect(seen.get(hud.path)?.trapRule).toBeUndefined()
  expect(call.mock.calls.filter(([, args]) => args.path === 'src/scripts/runtime/pure/trap.ts')).toHaveLength(1)
})

it('binds moving traps in a time trial entry and keeps starts independent', async () => {
  const seen = new Map<string, { assignment: string; trapRule?: string; raceRule: string; forkRule?: string; guideRule?: string; revealRule?: string; recordRule?: string }>()
  const { run, call, project } = setup(async turns => {
    const payload = JSON.parse(turns[0].text)
    seen.set(payload.writeOnly, payload)
    const name = payload.writeOnly === hud.path ? hud.mountHud : payload.writeOnly === server ? 'startServer' : 'startClient'
    return { text: 'export function ' + name + '() { return () => {} }', usage }
  }, undefined, { ...design(), markedFork: true, markedExits: true,
    jetRows: [{ area: 'Hall', vents: [[20, 1, 30], [21, 1, 30]] }], moments: [
    { kind: 'encounter', trap: 'jet', outcome: 'Flame plume' },
    { kind: 'discovery', reveal: 'lift', target: 'Arch', outcome: 'Open the arch' },
    { kind: 'route', race: 'trial', outcome: 'Beat a personal best' }
  ] })
  const original = call.getMockImplementation()!
  call.mockImplementation((tool, args) => {
    if (args.path === 'src/scripts/runtime/revealMotion.ts') return Promise.resolve(JSON.stringify({ content: 'export function revealMotion(game) {}' }))
    if (args.path === 'src/scripts/runtime/pure/reveal.ts') return Promise.resolve(JSON.stringify({ content: 'export function setReveal(game) {}' }))
    if (args.path === 'src/scripts/runtime/trapMotion.ts') return Promise.resolve(JSON.stringify({ content: 'export function trapMotion(game) {}' }))
    if (args.path === 'src/scripts/runtime/pure/raceRound.ts') return Promise.resolve(JSON.stringify({ content: 'exit?: Zone alternateReturn recoveryOf(player, now, traps) {} export function raceHint() {} export function forkHint(' }))
    if (args.path === 'src/scripts/runtime/pure/trap.ts') return Promise.resolve(JSON.stringify({ content: 'spray?: string; export function trapAt() {} export function jetRow(' }))
    if (args.path === 'src/scripts/runtime/pure/trialRecords.ts') return Promise.resolve(JSON.stringify({ content: 'export function trialRecords(game) {}' }))
    return original(tool, args)
  })
  const result = await run([split, hud])
  expect(JSON.stringify(result)).toContain('no setReveal call')
  expect(seen.get(server)?.revealRule).toContain('setReveal(game, target, true, player)')
  expect(project.get(split.path)).toContain('revealMotion(game, [{"target":"Arch","motion":"lift"}])')
  expect(project.get(split.path)).toContain('tick(dt); animate(); reveal()')
  expect(seen.get(client)?.trapRule).toContain('entry already animates')
  expect(seen.get(server)?.assignment).toContain('raceRound([player], p => game.positionOf(p), course, game.now(), game)')
  expect(seen.get(hud.path)?.guideRule).toContain('raceHint(game, myAddress)')
  expect(seen.get(server)?.guideRule).toContain('Set crossing')
  expect(seen.get(server)?.assignment).toContain('alternateReturn')
  expect(seen.get(server)?.assignment).toContain('race.recoveryOf(player, game.now(), traps)')
  expect(seen.get(server)?.assignment).toContain('race.sample(now, traps)')
  expect(seen.get(server)?.assignment).toContain('forkHint(fork)')
  expect(seen.get(hud.path)?.forkRule).toContain('game.state.forkHint')
  expect(seen.get(client)?.trapRule).toContain('Never copy trap coordinates')
  expect(seen.get(hud.path)?.raceRule).toContain('until the runner chooses Retry')
  expect(seen.get(hud.path)?.raceRule).toContain('Independent starts')
  expect(seen.get(server)?.trapRule).toContain('spray:"steam"')
  expect(seen.get(server)?.trapRule).toContain('...jetRow(')
  expect(seen.get(client)?.trapRule).not.toContain('...jetRow(')
  expect(seen.get(server)?.recordRule).toContain('record(player, finishedMs)')
  expect(seen.get(hud.path)?.recordRule).toContain('trialBest(game, myAddress)')
  expect(seen.get(client)?.recordRule).toBeUndefined()
  for (const path of [server, hud.path]) expect(seen.get(path)?.raceRule).toContain('finishedMs from takeStandings()[0].adjustedMs')
  expect(project.get(split.path)).toContain('const animate = trapMotion(game)')
  expect(project.get(split.path)).toContain('tick(dt); animate()')
})

it('keeps recovery on a shared transport when the project has the helper', async () => {
  const seen = new Map<string, string>()
  const { run, call } = setup(async turns => {
    const payload = JSON.parse(turns[0].text)
    seen.set(payload.writeOnly, payload.transferRule)
    return { text: 'export const entry = true', usage }
  }, undefined, { ...design(), moments: [{ kind: 'route', race: true, outcome: 'Escape to shore' }] })
  const original = call.getMockImplementation()!
  call.mockImplementation((tool, args) => args.path === 'src/scripts/runtime/pure/roundTransfer.ts'
    ? Promise.resolve(JSON.stringify({ content: 'export function publishTransfer() {}' }))
    : original(tool, args))
  await run([split, hud])
  expect(seen.get(server)).toContain('publishTransfer(game, player, position)')
  expect(seen.get(client)).toContain('pendingTransfer(game, myAddress)')
  expect(seen.get(hud.path)).toBeUndefined()
})

it('gives a staged race one shared result rule and keeps finish detection on the server', async () => {
  const seen = new Map<string, { raceRule: string; assignment: string; runtime: { name: string }[] }>()
  const { run } = setup(async turns => {
    const payload = JSON.parse(turns[0].text)
    seen.set(payload.writeOnly, payload)
    return { text: 'export const entry = true', usage }
  }, undefined, { ...design(), moments: [{ kind: 'route', race: true, outcome: 'Reach the last ferry', owner: split.path }] })
  await run([split, hud])
  expect(seen.get(server)?.runtime.map(r => r.name)).toEqual(['game.ts', 'pure/raceRound.ts', 'pure/roundTransfer.ts'])
  expect(seen.get(server)?.assignment).toContain('raceRound(invited')
  expect(seen.get(server)?.assignment).not.toContain('arenaRound(')
  expect(seen.get(client)?.assignment).toContain('roundTransfer()')
  for (const path of [client, server, hud.path]) expect(seen.get(path)?.raceRule).toContain('previous winners')
})

it('assigns round eligibility to the server and late-join recovery to the client', async () => {
  const assignments = new Map<string, string>()
  const { run } = setup(async turns => {
    const { writeOnly, assignment } = JSON.parse(turns[0].text)
    assignments.set(writeOnly, assignment)
    return { text: 'export const entry = true', usage }
  })
  await run([split])
  expect(assignments.get(server)).toContain('require confirmed entry before a win')
  expect(assignments.get(server)).toContain('arenaRound(')
  expect(assignments.get(server)).toContain('game.playerData<Stats>(player).get()')
  expect(assignments.get(server)).toContain('game.saved.get(key) inside game.onReady')
  expect(assignments.get(server)).toContain('personal retries separate from team resets')
  expect(assignments.get(server)).toContain('game.broadcast(name, data, player)')
  expect(assignments.get(server)).toContain('start zone excluding the finish')
  expect(assignments.get(client)).toContain('including winners at the next lobby')
  expect(assignments.get(client)).toContain('Apply the current phase on join and on changes')
  expect(assignments.get(client)).toContain('Cancel retries immediately on arrival or phase change')
  expect(assignments.get(client)).toContain('roundTransfer()')
  expect(assignments.get(server)).toContain('fourth predicate allowing course and exits')
})

it.each([['encounter', true], ['encounter', false], ['weather', false]] as const)('includes eligibility source once for the server handling %s (explicit %s)', async (kind, explicit) => {
  const seen = new Map<string, string[]>()
  let clientAssignment = ''
  const { run, call } = setup(async turns => {
    const { writeOnly, runtime, assignment } = JSON.parse(turns[0].text)
    if (writeOnly === client) clientAssignment = assignment
    seen.set(writeOnly, runtime.map((file: { name: string }) => file.name))
    return { text: 'export const entry = true', usage }
  }, undefined, { ...design(), moments: [{ kind, outcome: 'Evade the hazard', owner: split.path }] })
  const helper = 'pure/arenaRound.ts'
  await run([explicit ? { ...split, runtime: ['game.ts', helper] } : split, hud])
  expect(seen.get(server)).toEqual(['game.ts', helper])
  expect(seen.get(client)).toEqual(['game.ts', ...(explicit ? [helper] : []), 'pure/roundTransfer.ts', 'sceneNames.ts'])
  expect(seen.get(hud.path)).toEqual([])
  expect(clientAssignment).not.toContain('namedMovers')
  expect(call.mock.calls.filter(([, args]) => args.path === 'src/scripts/runtime/' + helper)).toHaveLength(1)
})

it('recommends binding moving scenery only when the runtime exposes it', async () => {
  const assignments = new Map<string, string>()
  const { run, call } = setup(async turns => {
    const { writeOnly, assignment } = JSON.parse(turns[0].text)
    assignments.set(writeOnly, assignment)
    return { text: 'export const entry = true', usage }
  })
  const read = call.getMockImplementation()!
  call.mockImplementation((tool, args) => args.path === 'src/scripts/runtime/sceneNames.ts'
    ? Promise.resolve(JSON.stringify({ content: 'export function namedMovers() {}' }))
    : read(tool, args))
  await run([{ ...split, job: 'Call game.newRound()' }])
  expect(assignments.get(client)).toContain('namedMovers')
  expect(assignments.get(server)).not.toContain('namedMovers')
})

it.each(['missing', 'roster', 'paired'])('checks server and HUD agreement at intermission (%s)', async mode => {
  const { run } = setup(async turns => {
    const { writeOnly, resultRule } = JSON.parse(turns[0].text)
    expect(resultRule).toContain('publishResult(game, player')
    expect(resultRule).toContain('roundResult(game, myAddress)')
    const publish = mode === 'roster' ? '' : 'publishResult(game, player, result)'
    const display = mode === 'paired' ? 'roundResult(game, me)' : mode === 'roster' ? 'wasAlive && !inArena' : 'phase'
    const text = writeOnly === server ? `export function startServer() { game.newRound(); ${publish}; alive = [] }`
      : writeOnly === client ? 'export function startClient() {}' : `export function mountShiftHud() { return ${display} }`
    return { text, usage }
  })
  const result = await run([{ ...split, job: 'Use game.newRound()' }, hud])
  const report = JSON.stringify(result.content)
  expect(report).toContain('Rules.ts')
  expect(report.includes('Check round result wiring')).toBe(mode === 'missing')
  expect(report.includes('removed survivor')).toBe(mode === 'roster')
})

it.each(['movePlayerTo(destination)', 'moveTo(destination)', 'playSound()'])('reviews broadcast relocation separately from transient effects (%s)', async action => {
  const { run } = setup(async turns => {
    const { writeOnly } = JSON.parse(turns[0].text)
    const text = writeOnly === server
      ? "export function startServer() { game.broadcast('start', destination, player) }"
      : `export function startClient() {
          function moveTo(d: Point): void {
            if (d) { void movePlayerTo({newRelativePosition: d}) }
          }
          game.onBroadcast<{ x: number; z: number }>('start', (d) => {
            const destination = toScenePosition(d)
            void ${action}
          })
          return () => {}
        }`
    return { text, usage }
  })
  const result = await run([split])
  expect(JSON.stringify(result.content).includes('miss a move')).toBe(action.startsWith('move'))
})

it.each([true, false])('reports missing integration in the original split batch (connected %s)', async connected => {
  const { run } = setup(async turns => {
    const { writeOnly } = JSON.parse(turns[0].text)
    const start = connected ? 'game.onPlayerJoin(player => { players[player] = {} })' : ''
    const text = writeOnly === server
      ? `export function startServer() {
          ${start}
          game.every(1, () => Object.keys(players).forEach(player => game.positionOf(player)))
          return () => {}
        }`
      : writeOnly === client
        ? `export function startClient() { ${connected ? 'mountShiftHud()' : ''} return () => {} }`
        : 'export function mountShiftHud() {}'
    return { text, usage }
  })
  const result = await run([split, { ...hud, mountHud: undefined }])
  const report = JSON.stringify(result.content)
  expect(report.includes('Position loop without game.onPlayerJoin')).toBe(!connected)
  expect(report.includes('No direct client reference to mountShiftHud')).toBe(!connected)
})

it.each([false, true])('flags reliance on avatar scans for server requests (uses positionOf %s)', async checked => {
  const { run } = setup(async turns => {
    const { writeOnly, assignment } = JSON.parse(turns[0].text)
    if (writeOnly === client) return { text: 'export function startClient() { return () => {} }', usage }
    expect(assignment).toContain('inReach({position, range}, game.positionOf(player))')
    expect(assignment).toContain('Reject missing positions')
    const text = `export function startServer() {
      game.onRequest('take', (_,player) => {
        for (const [e] of engine.getEntitiesWith(PlayerIdentityData, Transform)) display(e)
        return ${checked ? 'inReach(point, game.positionOf(player))' : 'true'}
      })
      return () => {}
    }`
    return { text, usage }
  })
  const result = await run([split])
  expect(JSON.stringify(result.content).includes('Server requests scan avatar entities')).toBe(!checked)
})

it.each([true, false])('reviews a custom request that accepts missing positions (allowed %s)', async allowed => {
  const text = `function inRange(player: unknown, target: Vec3 | null) {
    const p = playerPos(player)
    if (!p || !target) return ${allowed}
    return distance(p, target) < 6
  }
  game.onRequest('gather', (data, player) => inRange(player, node(data)))`
  const { run } = setup(async () => ({ text, usage }))
  const result = await run([files[0]])
  expect(JSON.stringify(result.content).includes('Range helper may allow a missing position')).toBe(allowed)
})

it('connects a separate HUD to the client side without an extra writer or a second attachment', async () => {
  const write = vi.fn<ModelWriter>(async turns => {
    const { writeOnly, assignment } = JSON.parse(turns[0].text)
    if (writeOnly === hud.path) {
      expect(assignment).toContain('mountShiftHud()')
      expect(assignment).toContain('mountCompactHud')
      expect(assignment).toContain('goals:[{label,done}]')
      expect(assignment).toContain('<HudGoals')
      return { text: 'export function mountShiftHud(): void {}', usage }
    }
    if (writeOnly === client) {
      expect(assignment).toContain('Do not mount it yourself')
      expect(assignment).toContain('bindSky(game,')
    }
    if (writeOnly === server) expect(assignment).toContain('game.onPlayerJoin')
    return { text: 'export function start' + (writeOnly === server ? 'Server' : 'Client') + '() { return () => {} }', usage }
  })
  const { project, run } = setup(write)
  await run([split, hud])
  expect(write).toHaveBeenCalledTimes(3)
  const entry = project.get(split.path)
  expect(entry).toContain("import { mountShiftHud as mountGameHud } from './ShiftHud'")
  expect(entry).toMatch(/return\s*}\s*this.tick = startClient\(this.entity\)\s*mountGameHud\(\)/)
  expect(entry?.match(/mountGameHud\(\)/g)).toHaveLength(1)
})

it('rejects ambiguous HUD ownership before writing and omits the entry when its HUD cannot be called', async () => {
  const write = vi.fn<ModelWriter>(async turns => {
    const { writeOnly } = JSON.parse(turns[0].text)
    if (writeOnly === hud.path) return { text: 'export function mountShiftHud(onPlay: () => void) {}', usage }
    return { text: 'export function start' + (writeOnly === server ? 'Server' : 'Client') + '() { return () => {} }', usage }
  })
  const { project, run } = setup(write)
  await expect(run([hud])).rejects.toThrow(/separate HUD/)
  await expect(run([{ ...split, mountHud: 'mountShiftHud' }])).rejects.toThrow(/separate HUD/)
  await expect(run([split, hud, { ...hud, path: 'src/scripts/Other.ts' }])).rejects.toThrow(/separate HUD/)
  await expect(run([split, { ...hud, mountHud: 'mountShiftHud()' }])).rejects.toThrow(/contract/)
  await expect(run([split, { ...hud, path: 'src/scripts/Effects.ts' }])).rejects.toThrow(/free path/)
  expect(write).not.toHaveBeenCalled()
  const result = await run([split, hud])
  expect(JSON.stringify(result.content)).toContain('mountShiftHud() with no arguments')
  expect(project.has(split.path)).toBe(false)
  expect(project.has(server)).toBe(true)
  expect(project.has(client)).toBe(true)
})

it('starts both sides together, reserves all three paths and waits to expose the entry', async () => {
  const latch = deferred()
  const calls: string[] = []
  const guide = vi.fn<Guidance>(() => 'Use signals from the assigned plan')
  const { project, tool, builds, call } = setup(async turns => {
    const { writeOnly, assignment, entry, guidance } = JSON.parse(turns[0].text)
    expect(guidance).toBe('Use signals from the assigned plan')
    const side = writeOnly === server ? 'Server' : 'Client'
    expect(entry).toBe(split.path)
    expect(assignment).toContain('start' + side)
    calls.push(writeOnly)
    if (writeOnly === server) await latch.promise
    return { text: 'export function start' + side + '(entity: Entity) { return (dt: number) => {} }', usage }
  }, guide)
  const jobs = backgroundModules(tool)
  const start = await jobs.tool.execute('test', { contract, files: [split] }, undefined, undefined, {} as never)
  expect(JSON.stringify(start.content)).toContain('Attach src/scripts/Rules.ts only')
  for (const path of [split.path, server, client]) expect(jobs.before('edit_file', { path })).toBe(jobs.settled())
  await vi.waitFor(() => expect(project.has(client)).toBe(true))
  expect(calls.sort()).toEqual([client, server])
  expect(guide.mock.calls.map(([job]) => job.role === 'script' && [job.name, job.side])).toEqual([
    [split.path, 'Server'], [split.path, 'Client']
  ])
  expect(project.has(split.path)).toBe(false)
  latch.resolve()
  await jobs.settled()
  expect(builds.takeUsage().calls).toBe(2)
  expect(call.mock.calls.filter(([, args]) => args.path === 'src/scripts/runtime/game.ts')).toHaveLength(1)
  expect(project.get(split.path)).toContain('export class Rules')
  expect(project.get(split.path)).toMatch(/if \(isServer\(\)\) \{\s*this.tick = startServer\(this.entity\)\s*return\s*\}\s*this.tick = startClient\(this.entity\)/)
  expect(jobs.takeReport()).toContain('export class Rules')
})

it('preserves existing files, refuses path collisions and never creates a dangling split entry', async () => {
  const { run, project, builds } = setup(async () => ({
    text: 'export function startClient(entity: Entity) { return () => {} }', usage
  }))
  await expect(run([split, { ...files[1], path: client.replace('.ts', '.tsx') }])).rejects.toThrow(/distinct/)
  await expect(run([split, { ...files[1], split: true }])).rejects.toThrow(/only the main/)
  await expect(run([{ ...split, path: 'src/scripts/A-B.ts' }])).rejects.toThrow(/PascalCase/)
  project.set(server, 'original')
  await expect(run([split])).rejects.toThrow(/free path/)
  expect(project.get(server)).toBe('original')
  expect(builds.takeUsage().calls).toBe(0)
  project.delete(server)
  const result = await run([split])
  expect(JSON.stringify(result.content)).toContain('Entry omitted')
  expect(project.has(server)).toBe(false)
  expect(project.has(split.path)).toBe(false)
  expect(project.has(client)).toBe(true)
})

it('overlaps layout with script generation and joins it before attachment or validation', async () => {
  const latch = deferred()
  const { tool, project } = setup(async () => {
    await latch.promise
    return { text: 'export function go() {}', usage }
  })
  const jobs = backgroundModules(tool)
  const start = () => jobs.tool.execute('test', { contract, files }, undefined, undefined, {} as never)
  await start()
  await expect(start()).rejects.toThrow('already running')
  expect(jobs.before('scene_request', { request: { type: 'createEntity' } })).toBeUndefined()
  expect(jobs.before('read_file', { path: 'scene.json' })).toBeUndefined()
  expect(jobs.takeReport()).toBeUndefined()
  const done = jobs.settled()
  expect(done).toBeDefined()
  expect(jobs.before('read_file', { path: files[0].path })).toBe(done)
  expect(jobs.before('scene_request', { request: { type: 'batch', requests: [{ type: 'attachScript' }] } })).toBe(done)
  for (const name of ['build', 'playtest', 'mobile_check']) expect(jobs.before(name, {})).toBe(done)
  expect(project.size).toBe(1)
  latch.resolve()
  await done
  expect(project.size).toBe(3)
  expect(jobs.takeReport()).toContain('File conflict')
  expect(jobs.takeReport()).toBeUndefined()
})

it('starts a lone game script beside art and rejects invalid jobs before reporting a start', async () => {
  const latch = deferred()
  const { tool, project, builds } = setup(async () => {
    await latch.promise
    return { text: 'export class Entry {}', usage }
  })
  const jobs = backgroundModules(tool)
  const start = (files: unknown[]) => jobs.tool.execute('test', { contract, files }, undefined, undefined, {} as never)
  await expect(start([])).rejects.toThrow('1–4')
  await expect(start([files[0], files[0]])).rejects.toThrow('distinct')
  expect(jobs.settled()).toBeUndefined()
  await start([files[0]])
  const art = await builds.slot(new AbortController().signal)
  expect(project.has(files[0].path)).toBe(false)
  expect(jobs.before('scene_request', { request: { type: 'placePrefab' } })).toBeUndefined()
  const ready = jobs.before('build', {})
  expect(ready).toBeDefined()
  art.release()
  latch.resolve()
  await ready
  expect(project.get(files[0].path)).toBe('export class Entry {}')
  expect(jobs.takeReport()).toContain('export class Entry')
})

it('cancels independent writers before a new turn can inherit their changes', async () => {
  const latch = deferred()
  const { tool, project } = setup(async () => {
    await latch.promise
    return { text: 'export function go() {}', usage }
  })
  const jobs = backgroundModules(tool)
  await jobs.tool.execute('test', { contract, files }, undefined, undefined, {} as never)
  jobs.abort()
  latch.resolve()
  await jobs.settled()
  expect(project.size).toBe(1)
  expect(jobs.takeReport()).toBeUndefined()
})

it('keeps a writer running when an optional runtime reference does not exist', async () => {
  const { run, project, call } = setup(async turns => {
    expect(JSON.parse(turns[0].text).runtime[0].source).toContain('Do not import')
    return { text: 'export const start = () => 123', usage }
  })
  call.mockResolvedValueOnce(JSON.stringify({ content: null, revision: null }))
  await run([files[0]])
  expect(project.get(files[0].path)).toContain('start')
})

it('shares one runtime excerpt across jobs without exposing the private implementation', async () => {
  const seen: string[] = []
  const { run, call } = setup(async turns => {
    seen.push(JSON.parse(turns[0].text).runtime[0].source)
    return { text: 'export const start = () => 1', usage }
  })
  call.mockResolvedValueOnce(JSON.stringify({
    content: '// Generated by Decentraland Studio.\nfunction defineSharedFact() {}\nexport const game = {}'
  }))
  await run([files[0], files[2]])
  expect(seen).toHaveLength(2)
  expect(seen[1]).toBe(seen[0])
  expect(seen[0]).toContain('export const game')
  expect(seen[0]).not.toContain('defineSharedFact')
  expect(call.mock.calls.filter(([name]) => name === 'read_file')).toHaveLength(1)
})

it('keeps a single wrapped source without a repeat writer call and refuses ambiguous fragments', async () => {
  const source = 'export const value = 1'
  const block = '```typescriptreact\n' + source + '\n```'
  const write = vi.fn().mockResolvedValueOnce({ text: 'Rules.ts\n' + block, usage })
    .mockResolvedValueOnce({ text: block + '\n' + block, usage })
  const { run, project } = setup(write)
  await run([files[0]])
  await run([files[2]])
  expect(project.get(files[0].path)).toBe(source)
  expect(project.has(files[2].path)).toBe(false)
  expect(write).toHaveBeenCalledTimes(2)
})

const marks = [
  { key: 'dusk', icon: 'tabler:moon-filled', pair: 'Token and west door' },
  { key: 'dawn', icon: 'tabler:sun-filled', pair: 'Shard and east door' }
]

it('shares each imported symbol between world and HUD with a single icon batch', async () => {
  const requests = new Map<string, Record<string, unknown>>()
  const { tool, call, project, builds } = setup(async turns => {
    const prompt = JSON.parse(turns[0].text)
    requests.set(prompt.writeOnly, prompt)
    const fn = prompt.writeOnly === server ? 'startServer' : prompt.writeOnly === client ? 'startClient' : 'mountShiftHud'
    return { text: 'export function ' + fn + '() {}', usage }
  })
  const batch = call.getMockImplementation()!
  call.mockImplementation(async (name, args) => {
    if (name !== 'scene_request') return batch(name, args)
    return JSON.stringify({ results: marks.map(mark => ({ ok: true, result: { path: 'assets/images/icons/' + mark.icon.replace(':', '-') + '.png' } })) })
  })
  const writer = backgroundModules(tool)
  await writer.tool.execute('test', { contract, marks, files: [split, hud] }, undefined, undefined, {} as never)
  await writer.settled()
  expect(call.mock.calls.filter(([name]) => name === 'scene_request').map(([, args]) => args.request))
    .toEqual([{ type: 'batch', requests: marks.map(m => ({ type: 'addIcon', id: m.icon })) }])
  expect(requests.get(client)?.symbols).toEqual(requests.get(hud.path)?.symbols)
  expect(requests.get(client)?.symbols).toMatchObject([
    { key: 'dusk', src: 'assets/images/icons/tabler-moon-filled.png' },
    { key: 'dawn', src: 'assets/images/icons/tabler-sun-filled.png' }
  ])
  expect(requests.get(client)?.markUsage).toContain('surfaceMark')
  expect(requests.get(server)?.matchKeys).toEqual(['dusk', 'dawn'])
  expect(requests.get(server)?.symbols).toBeUndefined()
  expect(writer.takeReport()).toContain('No direct surfaceMark')
  expect(project.has(split.path)).toBe(true)
  expect(builds.takeUsage().calls).toBe(3)
})

it('flags HUD-only symbols without treating a matching reference as proof of a working cue', () => {
  const icons = [{ key: 'dawn', src: 'sun.png' }, { key: 'dusk', src: 'moon.png' }]
  const hud = 'const icons = ["sun.png", "moon.png"]'
  const one = 'surfaceMark(a, "sun.png", pos, 1)'
  const warning = reviewMarks(icons, [hud, one])
  expect(warning).toContain('dusk')
  expect(warning).not.toContain('dawn')
  expect(reviewMarks(icons, [hud, one, 'surfaceMark(b, "moon.png", pos, 1)'])).toBe('')
})

it('never points a script at a missing or unexpected texture and keeps unrelated work', async () => {
  for (const result of [JSON.stringify({ results: [{ ok: false }, { ok: true, result: { path: 'unrelated.png' } }] }), 'unavailable']) {
    const { call, project, tool } = setup(async turns => {
      const { symbols } = JSON.parse(turns[0].text)
      expect(symbols).toMatchObject([{ src: null }, { src: null }])
      return { text: 'export function repair() {}', usage }
    })
    call.mockResolvedValueOnce(result)
    const reply = await tool.execute('test', { contract, marks, files: [files[0]] }, undefined, undefined, {} as never)
    expect(project.get(files[0].path)).toContain('repair')
    expect(JSON.stringify(reply.content)).toContain('Missing icon imports')
  }
})

it('skips the icon batch for a custom cue', async () => {
  const { call, tool } = setup(async turns => {
    expect(JSON.parse(turns[0].text)).not.toHaveProperty('symbols')
    return { text: 'export function light() {}', usage }
  })
  await tool.execute('test', { contract, marks: [], files: [files[0]] }, undefined, undefined, {} as never)
  expect(call.mock.calls.some(([name]) => name === 'scene_request')).toBe(false)
})

it('rejects collisions and invalid icon IDs before side effects', () => {
  const { call, tool } = setup(async () => ({ text: '', usage }))
  for (const override of [{ key: ' DUSK ' }, { icon: marks[0].icon }, { icon: 'tabler:../escape' }, { pair: ' ' }])
    expect(() => backgroundModules(tool).check({ contract, files, marks: [marks[0], { ...marks[1], ...override }] })).toThrow(/distinct keys/)
  expect(call).not.toHaveBeenCalled()
})

it.each([
  ['investment', true], ['investment', false], ['collection', true], ['collection', false], ['cooperation', true], ['cooperation', false]
] as const)('supplies %s objectives to client and HUD when supported (%s)', async (kind, available) => {
  const seen = new Map<string, { playRule?: string; actionRule?: string; runtime: { name: string }[] }>()
  const { run, call } = setup(async turns => {
    const payload = JSON.parse(turns[0].text)
    seen.set(payload.writeOnly, payload)
    const name = payload.writeOnly === hud.path ? hud.mountHud : payload.writeOnly === server ? 'startServer' : 'startClient'
    return { text: 'export function ' + name + '() { return () => {} }', usage }
  }, undefined, { ...design(), direction: playDirection({ play: {
    kind, first: 'Find seeds', turn: 'Grow a vine', later: 'Reach canopy', cue: 'Vine unfurls'
  } }) })
  const original = call.getMockImplementation()!
  call.mockImplementation((tool, args) => args.path === 'src/scripts/runtime/pure/nextAction.ts'
    ? Promise.resolve(JSON.stringify({ content: available ? 'export function nextAction() {} export function handoffStatus() {}' : null }))
    : original(tool, args))
  await run([split, hud])
  expect(call.mock.calls.filter(([, args]) => args.path === 'src/scripts/runtime/pure/nextAction.ts')).toHaveLength(1)
  expect(seen.get(server)?.playRule).toContain('authoritative')
  expect(seen.get(client)?.playRule).toContain('reply.ok')
  expect(seen.get(hud.path)?.playRule).toContain('Expire')
  expect(seen.get(server)?.playRule).not.toContain('reply.ok')
  expect(seen.get(server)?.runtime.map(r => r.name)).not.toContain('pure/nextAction.ts')
  for (const name of [client, hud.path]) {
    expect(seen.get(name)?.runtime.map(r => r.name)).toContain('pure/nextAction.ts')
    expect(!!seen.get(name)?.actionRule?.includes('handoffStatus')).toBe(available && kind === 'cooperation')
    if (available) expect(seen.get(name)?.actionRule).toContain('blocked')
    else expect(seen.get(name)?.actionRule).toBeUndefined()
  }
})

it.each(['current', 'older', 'absent'])('sends only supported decision and replay logic to the authoritative writer (%s)', async kit => {
  const available = kit !== 'absent'
  const seen = new Map<string, { decisionRule?: string; campaignRule?: string }>()
  const direction = playDirection({ play: {
    kind: 'creation', first: 'Blow glass', turn: 'Choose lens', later: 'Focus a beam', cue: 'A prism glows',
    afterWin: { win: 'Light the kiln', unlock: 'Blow colored glass', next: 'Repair a rose window',
      rule: 'Combine pigments', cue: 'Sunlight reveals a pattern', mastery: 'Design a matching window' },
    choice: { safe: { action: 'Polish', effect: 'Mirror', use: 'Reflect', metres: 0, work: 1 },
      alternative: { action: 'Grind', effect: 'Prism', use: 'Split beam', metres: 0, work: 2 }, recovery: 'Remelt glass' }
  } })
  const { run, call } = setup(async turns => {
    const payload = JSON.parse(turns[0].text)
    seen.set(payload.writeOnly, payload)
    const name = payload.writeOnly === hud.path ? hud.mountHud : payload.writeOnly === server ? 'startServer' : 'startClient'
    return { text: 'export function ' + name + '() { return () => {} }', usage }
  }, undefined, { ...design(), direction })
  const original = call.getMockImplementation()!
  call.mockImplementation((tool, args) => args.path === 'src/scripts/runtime/pure/decision.ts'
    ? Promise.resolve(JSON.stringify({ content: available ? 'export function decide() {}' : null }))
    : args.path === 'src/scripts/runtime/pure/campaign.ts'
      ? Promise.resolve(JSON.stringify({ content: kit === 'current' ? "export function advanceCampaign(event) { return event === 'restart' }\nexport function selectStage() {}" : available ? 'export function advanceCampaign() {}' : null }))
      : original(tool, args))
  await run([split, hud])
  expect(!!seen.get(server)?.campaignRule?.includes('advanceCampaign')).toBe(available)
  expect(seen.get(server)?.campaignRule?.includes('restart event')).toBe(kit === 'current')
  expect(seen.get(server)?.campaignRule?.includes('selectStage')).toBe(kit === 'current')
  for (const name of [client, hud.path]) {
    expect(seen.get(name)?.campaignRule).toContain('post-win goal')
    expect(seen.get(name)?.campaignRule).not.toContain('advanceCampaign')
  }
  expect(!!seen.get(server)?.decisionRule).toBe(available)
  expect(seen.get(client)?.decisionRule).toBeUndefined()
  expect(seen.get(hud.path)?.decisionRule).toBeUndefined()
})

it.each([true, false])('shares route selection between server and HUD when supported (%s)', async available => {
  const seen = new Map<string, string>()
  const direction = playDirection({ play: {
    kind: 'creation', first: 'Throw clay', turn: 'Light the kiln', later: 'Share a gift', cue: 'The door opens',
    afterWin: { win: 'Light a kiln', unlock: 'New craft', next: 'Supply the valley',
      rule: 'Choose one tool', cue: 'The workshop opens', mastery: 'Combine crafts' },
    finale: { label: 'Beacon', paths: ['Potter', 'Optician'], objective: 'Use both crafts', cue: 'Light on the hill',
      miss: 'Mirror misses. Tilt the lens.', replay: 'Change the target' },
    routes: [
      { method: 'Timing', miss: 'Early release cracks the bowl. Rewet the clay.', label: 'Potter', ability: 'Spin a wheel', objective: 'Make bowls', tradeoff: 'Spend clay' },
      { method: 'Position', miss: 'Beam misses. Turn the mirror.', label: 'Optician', ability: 'Shape glass', objective: 'Focus sunlight', tradeoff: 'Need clear sky' }
    ]
  } })
  const { run, call } = setup(async turns => {
    const payload = JSON.parse(turns[0].text)
    seen.set(payload.writeOnly, payload.campaignRule)
    const name = payload.writeOnly === hud.path ? hud.mountHud : payload.writeOnly === server ? 'startServer' : 'startClient'
    return { text: 'export function ' + name + '() { return () => {} }', usage }
  }, undefined, { ...design(), direction })
  const original = call.getMockImplementation()!
  call.mockImplementation((tool, args) => args.path === 'src/scripts/runtime/pure/campaign.ts'
    ? Promise.resolve(JSON.stringify({ content: available ? 'export function selectRoute() {}\nexport function resumeRoutes(labels, saved, finale?: string) {}' : null }))
    : original(tool, args))
  await run([split, hud])
  expect(seen.get(server)?.includes('updateRoutes')).toBe(available)
  expect(seen.get(hud.path)?.includes('routeOptions')).toBe(available)
  expect(seen.get(hud.path)).not.toContain('updateRoutes')
  expect(seen.get(client)).toContain('tradeoffs')
  for (const path of [server, hud.path]) {
    expect(seen.get(path)).toContain('winsByMastery')
    expect(seen.get(path)).toContain('Beacon')
    expect(seen.get(path)?.includes('THIRD argument')).toBe(available)
  }
})

it.each(['ts', 'tsx'])('briefs a single .%s writer on both sides of a refused action', async extension => {
  const direction = playDirection({ play: {
    kind: 'investment', first: 'Trade a shell', turn: 'Buy a net', later: 'Haul a catch', cue: 'The net opens'
  } })
  let rule = ''
  let count = 0
  const { run } = setup(async turns => {
    count++
    rule = JSON.parse(turns[0].text).playRule
    return { text: 'export function install() {}', usage }
  }, undefined, { ...design(), direction })
  await run([{ ...files[0], path: 'src/scripts/Shop.' + extension }])
  expect(count).toBe(1)
  expect(rule).toContain('authoritative')
  expect(rule).toContain('reply.ok')
  expect(rule).toContain('Expire')
})

it.each([true, false])('shares station rules only with compatible work scripts (%s)', async available => {
  const rules = new Map<string, string>()
  const { run, call } = setup(async turns => {
    const payload = JSON.parse(turns[0].text)
    rules.set(payload.writeOnly, payload.actionRule ?? '')
    const name = payload.writeOnly === hud.path ? hud.mountHud : payload.writeOnly === server ? 'startServer' : 'startClient'
    return { text: 'export function ' + name + '() { return () => {} }', usage }
  }, undefined, { ...design(), moments: [{ kind: 'work', outcome: 'Fire a pot' }] })
  const original = call.getMockImplementation()!
  call.mockImplementation((tool, args) => args.path === 'src/scripts/runtime/pure/nextAction.ts'
    ? Promise.resolve(JSON.stringify({ content: 'export function nextAction() {}' + (available ? ' export function stationAction() {}' : '') }))
    : original(tool, args))
  await run([split, hud])
  for (const path of [client, server, hud.path]) expect(rules.get(path)?.includes('stationAction')).toBe(available)
  expect(rules.get(server)).not.toContain('competing visible goals')
})

it('supplies departure rules to a planned work entry without an explicit game.ts reference', async () => {
  const guide = writerGuidance(await createSkillsComponent())
  const direction = playDirection({ play: {
    kind: 'investment', first: 'Arrange flowers', turn: 'Open the greenhouse', later: 'Grow a hybrid', cue: 'Buds appear'
  } })
  let text = ''
  const { run } = setup(async turns => {
    text = JSON.parse(turns[0].text).guidance
    return { text: 'export function arrange() {}', usage }
  }, guide, { ...design(), direction, moments: [{ kind: 'work', outcome: 'Bundle stems' }] })
  await run([{ path: 'src/scripts/Shop.ts', job: 'Arrange bouquets', runtime: ['pure/campaign.ts'] }])
  expect(text).toContain('onPlayerLeave')
  expect(text).toContain('full hands')
})
