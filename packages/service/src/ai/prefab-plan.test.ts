import { describe, expect, it } from 'vitest'
import { createTargets, expandLayout, layoutNotes, planDraft } from './prefab-plan.ts'

const place = { type: 'placePrefab', slug: 'builtin:trigger-zone' }
const ridge = { name: 'Ridge', x: 30, height: 6, z: 8 }
const design = { text: '', look: '', place: '', origins: [ridge] }

describe('planned placements', () => {
  it('keeps the planned camera when adding permissions at the same arrival', () => {
    const position = { x: 31.8, y: 0.65, z: 17.24 }
    const cameraTarget = { x: 31.2, y: 1.04, z: 17.75 }
    const plan = { ...design, opening: { position, cameraTarget } }
    const point = { name: 'Bench', position: { ...position }, cameraTarget: { x: 31.8, y: 2.04, z: 18 } }
    const edit = { type: 'sceneSettings', spawnPoints: [point] }
    const permissions = { ...edit, permissions: ['ALLOW_TO_TRIGGER_AVATAR_EMOTE'] }
    const moved = { ...permissions, spawnPoints: [{ ...point, position: { ...position, x: 32 } }] }
    expect(expandLayout({ type: 'batch', requests: [permissions, place] }, plan)).toEqual({
      type: 'batch', requests: [{ ...permissions, spawnPoints: [{ ...point, cameraTarget }] }, place]
    })
    expect(expandLayout(edit, plan)).toBe(edit)
    expect(expandLayout(moved, plan)).toBe(moved)
    expect(expandLayout(permissions, { ...plan, source: { framing: 'Aim directly at the bench' } })).toBe(permissions)
    expect(expandLayout(permissions, design)).toBe(permissions)
  })

  it('uses area coordinates once, leaves child offsets local and applies instance overrides', () => {
    const result = expandLayout({
      ...place, area: 'ridge', params: { who: 'this player', exitDelay: 2 },
      copies: [{ name: 'North', at: [-4, 0, 3] }, { name: 'South', params: { exitDelay: 0.5 } }],
      children: [{ slug: 'builtin:brass-lantern', name: 'Signal', at: [0, 1, 0] }]
    }, design)
    expect(result).toEqual({ type: 'batch', requests: [
      { ...place, name: 'North', position: { x: 26, y: 6, z: 11 }, params: { who: 'this player', exitDelay: 2 } },
      { type: 'placePrefab', slug: 'builtin:brass-lantern', name: 'North / Signal', parent: 'North', position: { x: 0, y: 1, z: 0 } },
      { ...place, name: 'South', position: { x: 30, y: 6, z: 8 }, params: { who: 'this player', exitDelay: 0.5 } },
      { type: 'placePrefab', slug: 'builtin:brass-lantern', name: 'South / Signal', parent: 'South', position: { x: 0, y: 1, z: 0 } }
    ] })
  })

  it('leaves normal requests untouched and keeps custom target components', () => {
    const normal = { type: 'batch', requests: [place] }
    expect(expandLayout(normal, design)).toBe(normal)
    const target = { type: 'createEntity', name: 'Caldera', area: 'Ridge', at: [2, 0, -2], components: { Transform: { scale: { x: 2, y: 2, z: 2 } } } }
    expect(expandLayout({ type: 'batch', requests: [target, place] }, design)).toEqual({
      type: 'batch', requests: [{ type: 'createEntity', name: target.name, components: { Transform: {
        scale: target.components.Transform.scale, position: { x: 32, y: 6, z: 6 }
      } } }, place]
    })
  })

  it('refuses unknown or ambiguous anchors, unsafe children, duplicate names and overlarge batches before writing', () => {
    expect(() => expandLayout({ ...place, area: 'Ridge' }, { ...design, origins: [ridge, ridge] })).toThrow(/ambiguous/)
    for (const patch of [
      { area: 'Missing' }, { area: 'Ridge', parent: 'Balloon' }, { at: [3, Infinity, 0] },
      { copies: [{ name: 'same' }, { name: ' SAME' }] },
      { copies: [{ name: 'bogus', type: 'deleteEntity' }] },
      { name: 'base', children: [{ type: 'deleteEntity', name: 'part', slug: 'prop' }] },
      { copies: Array.from({ length: 201 }, (_, i) => ({ name: String(i) })) }
    ]) expect(() => expandLayout({ ...place, ...patch }, design)).toThrow()
  })
})

it('refuses a second stock terrain request even in a layout batch', () => {
  const ground = { type: 'buildModel', into: 'Terrain', terrain: { theme: 'meadow', trees: 54 } }
  expect(() => expandLayout(ground, design)).toThrow('plan_game.world')
  expect(() => expandLayout({ type: 'batch', requests: [ground, place] }, design)).toThrow('plan_game.world')
})

it('places one display piece off the avatar axis on the default start parcel, facing the visitor', async () => {
  const signal = new AbortController().signal
  const target = { into: 'Portrait', nearSpawn: true }
  const scene = { scene: { base: '5,-2', parcels: ['5,-2'] }, spawnPoints: [
    { position: { x: 40, y: 0, z: 20 } },
    { default: true, position: { x: 8, y: 2, z: 15 }, cameraTarget: { x: 14, y: 2, z: 15 } }
  ] }
  const batch: unknown[] = []
  await createTargets([target], undefined, async (name, args) => {
    if (name === 'read_file') return JSON.stringify({ content: JSON.stringify(scene) })
    batch.push(args.request)
    return JSON.stringify({ results: [{ ok: true, result: { id: '124' } }] })
  }, signal)
  expect(batch).toMatchObject([{ requests: [{ components: { Transform: {
    position: { x: 10.5, y: 2, z: 13.8 }, rotation: { y: expect.any(Number), w: expect.any(Number) }
  } } }] }])
  await expect(createTargets([{ ...target, at: [0, 0, 0] }], undefined, async () => '', signal)).rejects.toThrow(/alone/)
  await expect(createTargets([target], undefined, async () => '{}', signal)).rejects.toThrow(/explicit/)
})

it('discards failed plans at the start of the next prompt and on replacement', () => {
  const draft = planDraft()
  expect(() => draft.prepare({ look: 'unfinished' })).toThrow('retry:true')
  draft.reset()
  expect(() => draft.prepare({ retry: true, game: 'new game' })).toThrow('No rejected plan')
  expect(() => draft.prepare({ game: 'a'.repeat(50) })).toThrow('retry:true')
  expect(() => draft.prepare({ look: 'b'.repeat(50) })).toThrow('game:')
  expect(() => draft.prepare({ retry: true, screen: 'c'.repeat(50) })).toThrow('game:')
})

it('shares nearby targets in the same coordinate frame without listing hidden templates', () => {
  const models = [
    { into: 'A', parent: 'Table', at: [0, 1, 2] },
    { into: 'B', parent: 'Table', at: [1, 1, 2] },
    { into: 'C', at: [2, 1, 0] },
    { into: 'D', parent: 'Table', at: [0, 0, 2], placePrefab: { slug: 'builtin:pickup-item', name: 'Item', params: { supply: 'look only' } } }
  ]
  const notes = layoutNotes(models, new Map(models.map((m, i) => [m.into, String(i)])))
  expect([...notes.keys()]).toEqual(['A', 'B'])
  expect(notes.get('A')).toContain('[["B",1,0,0]]')
})

it('repairs a physical action without turning it into a menu command on retry', () => {
  const draft = planDraft()
  const slide = { id: 'slide', target: 'Striker', input: 'A or D', via: 'Game', result: 'sweep' }
  const walk = { id: 'approach', target: 'Striker', input: 'Walk to table', via: 'Game', result: 'Arrive at table', avatar: 'walk' }
  const fields = ['game', 'look', 'place', 'screen', 'loop', 'content', 'session', 'feedback', 'firstTenSeconds']
  draft.reject({
    ...Object.fromEntries(fields.map(k => [k, 'Return the puck to the opposite end of the rink.'])),
    footprint: { width: 32, depth: 32 },
    bindings: { owner: 'local', targets: ['Striker'], actions: [{ ...slide, avatar: 'ui', motion: 'sweep' }, { ...walk, motion: 'Walk' }] }
  })
  const retry = (avatar: string) => draft.prepare({ retry: true, bindings: { actions: [{ ...slide, avatar }, walk] } })
  expect(() => retry('ui')).toThrow(/slide.*avatarMotions/)
  expect(() => retry('world')).toThrow(/slide.*avatarMotions/)
  expect(() => retry('walk')).toThrow(/slide.*avatarMotions/)
  expect(retry('clip')).toMatchObject({ bindings: { actions: [{ ...slide, avatar: 'clip' }, walk] } })
})

it('corrects individual model rows without dropping their siblings or dispatching an invalid plan', () => {
  const draft = planDraft()
  const prose = 'A dark glass stage with lanterns at the entrance.'
  const fields = ['game', 'look', 'place', 'screen', 'loop', 'content', 'session', 'feedback', 'firstTenSeconds']
  const bindings = { owner: 'local', targets: ['Stage'], actions: [{ id: 'light', input: 'tap', target: 'Stage', via: 'script', result: 'dawn' }] }
  const design = { bindings, ...Object.fromEntries(fields.map(field => [field, prose])), footprint: { width: 24, depth: 24 } }
  const models = Array.from({ length: 12 }, (_, i) => ({ into: 'Panel ' + i, brief: prose, at: [i, 0, 8], ...(i === 2 ? { detail: 'high', view: 'close' } : {}) }))
  const broken = models.map((model, i) => i === 2 || i === 9 ? { ...model, at: [i] } : model)
  expect(() => draft.prepare({ ...design, models: broken })).toThrow('modelRows')
  const patch = (modelRows: number[]) => draft.prepare({ retry: true, modelRows, models: [models[2]] })
  expect(() => patch([-1])).toThrow('modelRows')
  expect(() => patch([12])).toThrow('modelRows')
  expect(() => patch([2, 9])).toThrow('modelRows')
  expect(() => draft.prepare({ retry: true, modelRows: [2, 2], models: models.slice(2, 4) })).toThrow('modelRows')
  expect(() => patch([2])).toThrow('models.9.at')
  const fixed = draft.prepare({ retry: true, modelRows: [9], models: [models[9]] })
  expect(fixed).toEqual({ ...design, retry: true, models: models.map(model => ({ view: 'play', ...model })) })
  expect(() => patch([9])).toThrow('No rejected plan')
})

it('turns model and prefab fronts toward an approach and leaves local artwork unturned', async () => {
  const models = [
    { into: 'Market', role: 'focal' as const, area: 'Ridge', at: [4, 0, 0], face: [0, 0] },
    { into: 'Banner', role: 'support' as const, area: 'Ridge', at: [-4, 0, 0], face: [0, 0],
      placePrefab: { slug: 'builtin:task-point', name: 'Entry', offset: [0, 0, -1] } }
  ]
  const seen: unknown[] = []
  const result = await createTargets(models, design, async (_tool, args) => {
    seen.push(args.request)
    const rows = seen.length === 1 ? [{ rootId: '514' }] : [{ id: '515' }, { id: '516' }]
    return JSON.stringify({ results: rows.map(result => ({ ok: true, result })) })
  }, new AbortController().signal)
  expect(seen).toMatchObject([
    { requests: [{ type: 'placePrefab', position: { x: 26, y: 6, z: 8 }, rotation: { y: expect.closeTo(-Math.SQRT1_2) } }] },
    { requests: [
      { components: { Transform: { position: { x: 34, y: 6, z: 8 }, rotation: { y: expect.closeTo(Math.SQRT1_2) } } } },
      { parent: '514', components: { Transform: { position: { x: 0, y: 0, z: -1 } } } }
    ] }
  ])
  const scene = { ...design, source: { world: { spawn: [30, 10] } } }
  const light = { hour: 17, ambient: '#fff2da', brightness: 0.8 }
  const notes = layoutNotes(models, result.ids, scene, light)
  expect(notes.get('Market')).toContain('[["Banner",0,0,-7]]')
  expect(notes.get('Banner')).toContain('local -Z')
  expect(notes.get('Market')).toContain('[-2,-4]')
  expect(notes.get('Banner')).toContain('[2,-3]')
  expect(notes.get('Banner')).toContain('Frame "Market"')
  expect(notes.get('Market')).not.toContain('Frame "Banner"')
  expect(notes.get('Market')).toContain('[-0.707,0.707]')
  expect(layoutNotes(models, result.ids, scene, { ...light, hour: 22 }).get('Market')).not.toContain('Sunlight')
})

it('turns each copy independently and rejects ambiguous facing', () => {
  const pair = { ...place, face: [0, 0], copies: [{ name: 'East', at: [3, 0, 0] }, { name: 'West', at: [-3, 0, 0] }] }
  expect(expandLayout(pair)).toMatchObject({ requests: [
    { rotation: { y: expect.closeTo(Math.SQRT1_2) } }, { rotation: { y: expect.closeTo(-Math.SQRT1_2) } }
  ] })
  expect(() => expandLayout({ ...place, face: [1, 2] })).toThrow(/explicit/)
  expect(() => expandLayout({ ...place, at: [1, 3, 2], face: [1, 2] })).toThrow(/away/)
  expect(() => expandLayout({ type: 'createEntity', at: [0, 0, 0], face: [2, 0],
    components: { Transform: { rotation: {} } } })).toThrow(/either/)
})
