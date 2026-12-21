import { describe, expect, it } from 'vitest'
import { createTargets, expandLayout, layoutNotes, planDraft } from './prefab-plan.ts'

const place = { type: 'placePrefab', slug: 'builtin:trigger-zone' }
const ridge = { name: 'Ridge', x: 30, height: 6, z: 8 }
const design = { text: '', look: '', place: '', origins: [ridge] }

describe('planned placements', () => {
  const grid = { columns: 2, rows: 2, dx: -2, dz: 3 }
  const seats = { ...place, name: 'Seat', at: [4, 0, 1], grid }

  it('expands a grid exactly like explicit copies, with per-instance facing and local children', () => {
    const shared = { ...place, area: 'Ridge', face: [0, 0], params: { exitDelay: 2 },
      children: [{ slug: 'builtin:brass-lantern', name: 'Lamp', at: [1, 1, 0] }] }
    const copies = [[4, 0, 1], [2, 0, 1], [4, 0, 4], [2, 0, 4]].map((at, i) => ({ name: 'Seat ' + (i + 1), at }))
    expect(expandLayout({ ...seats, ...shared }, design)).toEqual(expandLayout({ ...shared, copies }, design))
  })

  it('supports a single axis, parent offsets and exactly 200 placements', () => {
    expect(expandLayout({ ...seats, parent: 'Room', grid: { columns: 1, rows: 2, dz: -0.5 } })).toEqual({
      type: 'batch', requests: [
        { ...place, name: 'Seat 1', parent: 'Room', position: { x: 4, y: 0, z: 1 } },
        { ...place, name: 'Seat 2', parent: 'Room', position: { x: 4, y: 0, z: 0.5 } }
      ]
    })
    const row = { ...seats, grid: { columns: 200, rows: 1, dx: 1 } }
    expect(expandLayout(row)).toHaveProperty('requests.length', 200)
    expect(() => expandLayout({ ...row, children: [{ slug: 'lamp', name: 'Light' }] })).toThrow(/smaller/)
    expect(() => expandLayout({ type: 'batch', requests: [place, row] })).toThrow(/200/)
  })

  it('rejects disabled, malformed, nested or ambiguous grids before dispatch', () => {
    expect(() => expandLayout(seats, design, false)).toThrow(/copies/)
    for (const patch of [
      { grid: null }, { grid: { ...grid, rows: 0 } }, { grid: { ...grid, columns: 1.5 } },
      { grid: { ...grid, dx: Infinity } }, { grid: { ...grid, dz: 0 } }, { grid: { ...grid, size: 2 } },
      { grid: { rows: 2, columns: 2 } }, { name: ' ' }, { at: [1, 0] }, { position: {} },
      { copies: [] }, { type: 'createEntity' }, { children: [{ slug: 'lamp', name: 'Light', at: [1, 0, 0], grid }] }
    ]) expect(() => expandLayout({ ...seats, ...patch })).toThrow()
    expect(() => expandLayout({ type: 'batch', requests: [seats, { ...place, name: ' seat 2' }] })).toThrow(/distinct/)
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

it('uses planned terrain sizes, heights and paths in a normal editable model script', () => {
  const origins = [{ ...ridge, radius: 6 }, { name: 'Lake', radius: 7, x: 60, z: 14, height: 4 }]
  const world = { ...design, origins, footprint: { width: 90, depth: 60 } }
  const ground = { type: 'buildModel', name: 'Foothills', terrain: { theme: 'autumn', trees: 90 } }
  const result = expandLayout(ground, world) as { code: string }
  expect(result).toMatchObject({ name: ground.name, position: { x: 0, y: 0, z: 0 } })
  expect(result.code).toContain(JSON.stringify(JSON.stringify({
    paths: [{ from: 'Ridge', to: 'Lake' }], winding: true, grove: 'Lake', ...ground.terrain, size: [90, 60], areas: origins
  })))
  const custom = expandLayout({ ...ground, terrain: { ...ground.terrain, grove: 'Ridge' } }, world) as { code: string }
  expect(custom.code).toContain(JSON.stringify(JSON.stringify({
    paths: [{ from: 'Ridge', to: 'Lake' }], winding: true, grove: 'Ridge', ...ground.terrain, size: [90, 60], areas: origins
  })))
  expect(expandLayout({ type: 'batch', requests: [ground, place] }, world)).toEqual({ type: 'batch', requests: [result, place] })
  expect(() => expandLayout(ground, design)).toThrow(/footprint/)
  expect(() => expandLayout({ ...ground, code: 'old' }, world)).toThrow(/custom transform/)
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

it('corrects individual model rows without dropping their siblings or dispatching an invalid plan', () => {
  const draft = planDraft()
  const prose = 'A dark glass stage with lanterns at the entrance.'
  const fields = ['game', 'look', 'place', 'screen', 'loop', 'content', 'session', 'feedback', 'firstTenSeconds']
  const design = { ...Object.fromEntries(fields.map(field => [field, prose])), footprint: { width: 24, depth: 24 } }
  const models = Array.from({ length: 12 }, (_, i) => ({ into: 'Panel ' + i, brief: prose, at: [i, 0, 8] }))
  const broken = models.map((model, i) => i === 2 || i === 9 ? { ...model, at: [i] } : model)
  expect(() => draft.prepare({ ...design, models: broken })).toThrow('modelRows')
  const patch = (modelRows: number[]) => draft.prepare({ retry: true, modelRows, models: [models[2]] })
  expect(() => patch([-1])).toThrow('modelRows')
  expect(() => patch([12])).toThrow('modelRows')
  expect(() => patch([2, 9])).toThrow('modelRows')
  expect(() => draft.prepare({ retry: true, modelRows: [2, 2], models: models.slice(2, 4) })).toThrow('modelRows')
  expect(() => patch([2])).toThrow('models.9.at')
  const fixed = draft.prepare({ retry: true, modelRows: [9], models: [models[9]] })
  expect(fixed).toEqual({ ...design, retry: true, models })
  expect(() => patch([9])).toThrow('No rejected plan')
})

it('turns model and prefab fronts toward an approach and leaves local artwork unturned', async () => {
  const models = [
    { into: 'Market', area: 'Ridge', at: [4, 0, 0], face: [0, 0] },
    { into: 'Banner', area: 'Ridge', at: [-4, 0, 0], face: [0, 0],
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
  const notes = layoutNotes(models, result.ids, design)
  expect(notes.get('Market')).toContain('[["Banner",0,0,-7]]')
  expect(notes.get('Banner')).toContain('local -Z')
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

it('shares the actual field root in the writer frame only for confirmed world-space siblings', () => {
  const field = { into: 'Token', at: [32, 0, 32], placePrefab: {
    slug: 'builtin:collection-field', name: 'Field', params: { radius: 11 }, offset: [1, 2, 3] } }
  const models = [field, { into: 'Floor', at: [32, 0, 32] },
    { into: 'Arch', at: [40, 1, 32], face: [32, 32] }, { into: 'Child', parent: 'Arch', at: [0, 0, 0] }]
  const ids = new Map(models.map((m, i) => [m.into, String(i)]))
  const measured: boolean[] = []
  const layout = { enabled: true, observe: (sent: boolean) => measured.push(sent) }
  const notes = layoutNotes(models, ids, undefined, layout)
  expect(notes.get('Floor')).toContain('center [0,0,0], radius 11')
  expect(notes.get('Arch')).toContain('center [0,-1,-8], radius 11')
  expect(notes.get('Token')).not.toContain('Playable disk')
  expect(notes.has('Child')).toBe(false)
  expect(measured).toEqual([true, true])
  expect(layoutNotes(models, ids, undefined, { ...layout, enabled: false })).toEqual(layoutNotes(models, ids))
  expect(measured).toEqual([true, true, false, false])
  ids.delete('Token')
  expect(layoutNotes(models, ids, undefined, layout).get('Floor')).not.toContain('Playable disk')
  expect(measured).toHaveLength(4)
})
