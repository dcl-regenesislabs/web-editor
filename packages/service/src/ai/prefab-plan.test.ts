import { describe, expect, it } from 'vitest'
import { designOf } from './game-plan.ts'
import { STARTER_SITE } from '../../../contract/src/assistant.ts'
import { destinationModels, createTargets, expandLayout, layoutNotes, layoutWarning, PART_PLAN_SCHEMA, planDraft, resolveCrossings, worldGround } from './prefab-plan.ts'
import { bridgeLandings, placeFlood, placeLandscape, placeLighting, placeWeather, raceFork, racePace, recoverySpots, trailMarkers } from './journey-scenery.ts'

const place = { type: 'placePrefab', slug: 'builtin:trigger-zone' }
const ridge = { name: 'Ridge', x: 30, height: 6, z: 8 }
const design = { text: '', look: '', place: '', origins: [ridge] }

it('reports all short approaches in one retry while logging only the constraint', () => {
  const messages: string[] = []
  const draft = planDraft({ info: line => messages.push(line) })
  const plan = { models: [], world: { ground: 'journey' } }
  const origins = [
    { ...ridge, name: 'A', radius: 4, height: 0 },
    { ...ridge, name: 'Private Peak', radius: 3, x: 46, height: 10 },
    { ...ridge, name: 'C', radius: 5, x: 64, height: 4 }
  ]
  try {
    worldGround(plan, { ...design, origins, footprint: { width: 96, depth: 96 } })
    expect.fail('Expected a slope rejection')
  } catch (error) {
    if (!(error instanceof Error)) throw error
    const retry = draft.rejectBeforeDispatch(plan, error, 'terrain')
    expect(retry.message).toContain('A to Private Peak needs 32 m')
    expect(retry.message).toContain('Private Peak to C needs 23 m')
    expect(messages).toEqual(['assistant plan rejected reason=terrain field=slope'])
  }
})

describe('planned placements', () => {
  it('keeps the first named hitbox alongside its copies without doubling an explicit list', () => {
    const first = { type: 'createEntity', name: 'Target 1', at: [3, 0, 0], box: [1, 1, 1], collider: 'pointer' }
    const copies = [{ name: 'Target 2', at: [6, 0, 0] }, { name: 'Target 3', at: [9, 0, 0] }]
    const all = [{ name: first.name, at: first.at }, ...copies]
    const expected = { requests: all.map(({ name, at }) => ({
      name, components: { Transform: { position: { x: at[0] } }, MeshCollider: { collisionMask: 1 } }
    })) }
    expect(expandLayout({ ...first, copies })).toMatchObject(expected)
    expect(expandLayout({ ...first, copies: all })).toMatchObject(expected)
    expect(expandLayout({ ...first, at: undefined, copies })).toMatchObject({ requests: expected.requests.slice(1) })
  })

  it('keeps the named prefab and its children before additional placements', () => {
    const input = { ...place, name: 'A', at: [0, 0, 0], copies: [{ name: 'B', at: [2, 0, 0] }],
      children: [{ name: 'Lamp', slug: 'builtin:brass-lantern', at: [0, 1, 0] }] }
    expect(expandLayout(input)).toMatchObject({ requests: [
      { name: 'A' }, { name: 'A / Lamp', parent: 'A' }, { name: 'B' }, { name: 'B / Lamp', parent: 'B' }
    ] })
  })

  it('flags child distortion on a scaled collider without changing the placement', () => {
    const platform = { type: 'createEntity', name: 'Lift', box: [5, 0.2, 3], collider: true }
    const control = { type: 'createEntity', name: 'Control', parent: 'Lift', at: [0, 1, 1] }
    const attach = { type: 'setComponent', to: 'Panel', component: 'Transform', patch: { parent: 'Lift' } }
    const check = (...requests: unknown[]) => layoutWarning(expandLayout({ type: 'batch', requests }))
    expect(check(platform, control)).toMatch(/scale/)
    expect(check(platform, attach)).toMatch(/scale/)
    expect(check(platform)).toBeUndefined()
    expect(check({ ...platform, box: [2, 2, 2] }, control)).toBeUndefined()
    expect(check({ type: 'createEntity', name: 'Lift' }, { ...platform, name: 'Deck', parent: 'Lift' }, control)).toBeUndefined()
  })

  it('expands shared geometry into editable components with local overrides', () => {
    const input = {
      type: 'createEntity', parent: 'Deck', box: [2, 0.2, 3], collider: true,
      copies: [
        { name: 'Pad', at: [0, 1, 0], rgb: [0.5, 0, 1], collider: false },
        { name: 'Handle', parent: 'Gate', at: [1, 2, 3], collider: 'pointer' },
        { name: 'Support', at: [0, 0, 0], collider: 'physics' },
        { name: 'Floor', at: [0, 0, 0] }
      ]
    }
    const original = structuredClone(input)
    const scale = { x: 2, y: 0.2, z: 3 }
    expect(expandLayout(input)).toStrictEqual({ type: 'batch', requests: [
      { type: 'createEntity', name: 'Pad', parent: 'Deck', components: {
        Transform: { position: { x: 0, y: 1, z: 0 }, scale },
        MeshRenderer: { mesh: { box: {} } },
        Material: { material: { pbr: { albedoColor: { r: 0.5, g: 0, b: 1, a: 1 }, metallic: 0, roughness: 1 } } }
      } },
      { type: 'createEntity', name: 'Handle', parent: 'Gate', components: {
        Transform: { position: { x: 1, y: 2, z: 3 }, scale }, MeshCollider: { mesh: { box: {} }, collisionMask: 1 }
      } },
      { type: 'createEntity', name: 'Support', parent: 'Deck', components: {
        Transform: { position: { x: 0, y: 0, z: 0 }, scale }, MeshCollider: { mesh: { box: {} }, collisionMask: 2 }
      } },
      { type: 'createEntity', name: 'Floor', parent: 'Deck', components: {
        Transform: { position: { x: 0, y: 0, z: 0 }, scale }, MeshCollider: { mesh: { box: {} } }
      } }
    ] })
    expect(input).toEqual(original)
  })

  it('keeps ordinary components on repeated targets at planned heights', () => {
    const components = { VisibilityComponent: { visible: false } }
    expect(expandLayout({ type: 'createEntity', components, area: 'Ridge', copies: [
      { name: 'Left', at: [-1, 0, 0] }, { name: 'Right', at: [1, 0, 0] }
    ] }, design)).toEqual({ type: 'batch', requests: [
      { type: 'createEntity', name: 'Left', components: { ...components, Transform: { position: { x: 29, y: 6, z: 8 } } } },
      { type: 'createEntity', name: 'Right', components: { ...components, Transform: { position: { x: 31, y: 6, z: 8 } } } }
    ] })
  })

  it('rejects invalid boxes and conflicting copy fields before dispatch', () => {
    const item = { type: 'createEntity', box: [1, 2, 3], collider: true }
    for (const patch of [
      { box: [1, 0, 2] }, { box: [1, 1] }, { box: [1, Infinity, 1] }, { components: {} },
      { rgb: [0, 100, 0] }, { rgb: [1, '1', 1] }, { collider: false }, { collider: 'yes' },
      { copies: [{ name: 'A' }, { name: 'B', type: 'deleteEntity' }] }, { copies: [{ name: 'A', params: {} }] }
    ]) expect(() => expandLayout({ ...item, ...patch })).toThrow()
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
  expect(result.code).toContain('ground.trails')
  expect(result.code).toContain('addons.note("Trail",from,to,width')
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
  expect(() => draft.prepare({ look: 'b'.repeat(50), moments: [{ kind: 'work', outcome: 'Finish the task', requested: true }] })).toThrow('game:')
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

it('asks new module plans to choose cues and accepts older jobs without an icon batch', () => {
  expect(PART_PLAN_SCHEMA.properties.modules.required).toContain('marks')
  const prose = 'A dark glass stage with lanterns at the entrance.'
  const fields = ['game', 'look', 'place', 'screen', 'loop', 'content', 'session', 'feedback', 'firstTenSeconds']
  const modules = { contract: 'Signal the next note', files: [{ path: 'src/scripts/Song.ts', job: 'Play the notes' }] }
  const plan = { modules, moments: [{ kind: 'signals', requested: true, outcome: prose }],
    ...Object.fromEntries(fields.map(field => [field, prose])), footprint: { width: 24, depth: 24 } }
  const legacy = planDraft().prepare(plan)
  expect(legacy).toMatchObject({ modules: { marks: [] } })
  expect(designOf(legacy)?.place).toBe(prose)
  expect(modules).not.toHaveProperty('marks')
  const marks = [{ key: 'sun', icon: 'tabler:sun-filled', pair: 'Bell and mallet' }]
  const placed = planDraft().prepare({ ...plan, modules: { ...modules, marks } })
  expect(designOf(placed)?.place).toContain('Bell and mallet')
})

it('corrects individual model rows without dropping their siblings or dispatching an invalid plan', () => {
  const draft = planDraft()
  const prose = 'A dark glass stage with lanterns at the entrance.'
  const fields = ['game', 'look', 'place', 'screen', 'loop', 'content', 'session', 'feedback', 'firstTenSeconds']
  const design = { moments: [{ kind: 'signals', requested: true, outcome: prose }], ...Object.fromEntries(fields.map(field => [field, prose])), footprint: { width: 24, depth: 24 } }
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
  expect(fixed).toEqual({ ...design, world: null, retry: true, models })
  expect(() => patch([9])).toThrow('No rejected plan')
})

it('leaves no orphan copies after rejecting a source frame and keeps independent placements', async () => {
  const result = await createTargets([
    { into: 'Lamp', area: 'Missing', at: [0, 0, 0] },
    { into: 'Kiosk', area: 'Ridge', at: [2, 0, 1] },
    { into: 'Lamp 2', copyOf: 'Lamp', area: 'Ridge', at: [0, 0, 0] }
  ], design, async (_name, args) => {
    expect(args.request).toMatchObject({ requests: [{ name: 'Kiosk' }] })
    return JSON.stringify({ results: [{ ok: true, result: { id: '515' } }] })
  }, new AbortController().signal)
  expect([...result.ids]).toEqual([['Kiosk', '515']])
  expect(result.failures.get('Lamp')).toContain('Unknown or ambiguous')
  expect(result.failures.get('Lamp 2')).toContain('corrected source model Lamp')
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

it('aims a facade and its writer at a world spawn even inside a distant area', async () => {
  const opening = { spawn: [30, 6, 2], stand: [30, 6, 7], entity: 'Door' }
  const planned = { ...design, moments: [{ kind: 'work' as const, opening, outcome: 'Door opens' }] }
  const models = [
    { into: 'Hall', at: [0, 0, 5], area: 'Ridge', face: 'spawn' as const },
    { into: 'Door', at: [0, 0, 1], area: 'Ridge', face: 'center' as const }
  ]
  const requests: unknown[] = []
  const result = await createTargets(models, planned, async (_tool, args) => {
    requests.push(args.request)
    return JSON.stringify({ results: ['515', '516'].map(id => ({ ok: true, result: { id } })) })
  }, new AbortController().signal)
  expect(requests).toMatchObject([{ requests: [13, 9].map(z => ({
    components: { Transform: { position: { x: 30, y: 6, z }, rotation: { y: 0, w: 1 } } }
  })) }])
  expect(layoutNotes(models, result.ids, planned).get('Hall')).toContain('["Door",0,0,-4]')
  const set = [{ ...models[0], setSize: [16, 32] }, models[1]]
  expect(layoutNotes(set, result.ids, planned).get('Hall')).toContain('estimated trailing camera at local [0,3,-17]')
  const sign = { ...place, area: 'Ridge', at: [6, 0, -6], face: 'spawn' }
  expect(expandLayout(sign, planned)).toMatchObject({ requests: [{ rotation: { y: expect.closeTo(Math.SQRT1_2) } }] })
  expect(() => expandLayout(sign, design)).toThrow('opening.spawn')
  expect(() => expandLayout({ ...place, at: [1, 0, 0], face: 'center' }, planned)).toThrow('named area')
  expect(() => expandLayout({ ...place, at: [1, 0, 0], face: 'spawn', parent: 'Hall' }, planned)).toThrow('root placement')
})

it('aims a destination at the named inbound area and keeps the writer in the same frame', async () => {
  const planned = { ...design, origins: [ridge, { ...ridge, name: 'Cliff', x: 90, z: 53, height: 32 }] }
  const models = [
    { into: 'Cabin', area: 'Ridge', at: [0, 0, 0], face: { area: 'Cliff' } },
    { into: 'Arch', area: 'Cliff', at: [0, 0, 0] }
  ]
  const result = await createTargets(models, planned, async (_tool, args) => {
    const half = Math.atan2(-60, -45) / 2
    expect(args.request).toMatchObject({ requests: [
      { components: { Transform: { rotation: { y: Math.sin(half), w: Math.cos(half) } } } },
      { components: { Transform: { position: { x: 90, y: 32, z: 53 } } } }
    ] })
    return JSON.stringify({ results: ['510', '511'].map(id => ({ ok: true, result: { id } })) })
  }, new AbortController().signal)
  const note = layoutNotes(models, result.ids, planned).get('Cabin')
  expect(note).toContain('["Arch",0,26,-75]')
  expect(note).toContain('clear opening')
  const entry = { ...place, at: [0, 0, 0], face: { area: 'Cliff' } }
  expect(() => expandLayout(entry, design)).toThrow('Unknown or ambiguous')
  expect(() => expandLayout({ ...entry, parent: 'Stand' }, planned)).toThrow('root placement')
  expect(() => expandLayout({ ...entry, area: 'Cliff' }, planned)).toThrow('away from the target')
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

it('allows a single outdoor workspace with themed ground and no implicit route', () => {
  const words = 'A compact courtyard with a lit stage at its center.'
  const design = {
    game: words, look: words, place: words, screen: words, loop: words, content: words, session: words,
    feedback: words, firstTenSeconds: words, footprint: { width: 32, depth: 32 }, singleView: true,
    moments: [{ kind: 'puzzle', outcome: words, requested: true }],
    areas: [{ name: 'Stage', x: 16, z: 16, radius: 10, height: 0, landmark: words, introduces: words, gate: '', mood: words }]
  }
  expect(planDraft().prepare(design)).toEqual({ ...design, world: null })
  const planned = designOf(design)
  const result = expandLayout({ type: 'buildModel', into: 'Terrain', terrain: { theme: 'desert' } }, planned) as { code: string }
  expect(result.code).toContain('desert')
  expect(result.code).toContain('Stage')
  expect(result.code).not.toContain('from')
})

it('checks ground under planned models and copies in world coordinates without guessing about child offsets', () => {
  const words = 'An exposed climb between two sheltered clearings.'
  const design = designOf({
    game: words, look: words, place: words, screen: words, loop: words, content: words, session: words,
    feedback: words, firstTenSeconds: words, footprint: { width: 90, depth: 60 },
    areas: [{ ...ridge, radius: 6 }],
    models: [
      { into: 'Tower', area: 'ridge', at: [1, 0, 2], also: [
        { into: 'Pole', at: [40, 5, 30] }, { into: 'Local', parent: 'Deck', at: [1, 2, 3] }
      ] },
      { into: 'Unresolved', area: 'unknown', at: [1, 2, 3] },
      { into: 'Outside', at: [120, 1, 1] }
    ]
  })
  const result = expandLayout({ type: 'buildModel', into: 'Terrain', terrain: { theme: 'snow' } }, design) as { code: string }
  expect(result.code).toContain('[["Tower",31,6,10],["Pole",40,5,30]]')
  expect(result.code).toContain('ground.heightAt(x,z)')
  expect(result.code).not.toMatch(/Local|Unresolved|Outside/)
})

it('allows a pickup to own its model in a mixed batch without weakening cross-target checks', async () => {
  const signal = new AbortController().signal
  const coin = { into: 'Coin', at: [1, 0, 1], placePrefab: { slug: 'builtin:pickup-item', name: 'Coin' } }
  const chest = { into: 'Chest', at: [2, 0, 1] }
  const calls: unknown[] = []
  const result = await createTargets([coin, chest], undefined, async (_name, args) => {
    calls.push(args.request)
    const result = calls.length === 1 ? { rootId: '501' } : { id: '502' }
    return JSON.stringify({ results: [{ ok: true, result }] })
  }, signal)
  expect(calls).toMatchObject([
    { requests: [{ type: 'placePrefab', name: 'Coin' }] },
    { requests: [{ type: 'createEntity', name: 'Chest' }] }
  ])
  expect([...result.ids]).toEqual([['Coin', '501'], ['Chest', '502']])
  expect(result.roots.get('Coin')).toBe('501')
  for (const patch of [{ name: 'Chest' }, { slug: 'builtin:task-point' }]) {
    const conflict = { ...coin, placePrefab: { ...coin.placePrefab, ...patch } }
    await expect(createTargets([conflict, chest], undefined, async () => '', signal)).rejects.toThrow(/distinct/)
  }
})

it('fits a single moving Sea to a flooded route without duplicating water or claiming a failed placement', async () => {
  const plan = { models: [], world: { ground: 'journey', flooded: true, theme: 'tropical', seed: 19, trees: 60 } }
  const fresh = { ...design, groundBuilt: true, footprint: { width: 160, depth: 256 }, origins: [
    { name: 'Camp', x: 32, z: 20, radius: 8, height: 4 }, { name: 'Pier', x: 80, z: 204, radius: 10, height: 2 }
  ] }
  const code = worldGround(plan, fresh)!.code
  const options = JSON.parse(JSON.parse(code.split('\n')[0].slice('const ground=addons.terrain(JSON.parse('.length, -2)))
  expect(options).toMatchObject({ size: [160, 256], floodLevel: 1.5, edge: 'rim', relief: 0.45, base: 0.7, areas: fresh.origins })
  expect(() => worldGround(plan, { ...fresh, origins: fresh.origins.map(a => ({ ...a, height: 0 })) })).toThrow('1.5 m')
  const requests: unknown[] = []
  const call = async (_tool: string, args: Record<string, unknown>) => {
    requests.push(args.request)
    return JSON.stringify({ rootId: '42' })
  }
  expect(await placeFlood(plan, { ...fresh, groundBuilt: false }, call)).toBe('')
  expect(await placeFlood({ world: { ...plan.world, ground: 'preserve' } }, fresh, call)).toBe('')
  expect(await placeFlood({ world: { ground: 'journey' } }, fresh, call)).toBe('')
  expect(await placeFlood({ ...plan, models: [{ placePrefab: { slug: 'builtin:sea' } }] }, { ...fresh }, call)).toContain('planned Sea')
  expect(await placeFlood(plan, fresh, call)).toContain('42')
  expect(requests).toMatchObject([{ slug: 'builtin:sea', position: { x: 80, y: 1.5, z: 128 },
    params: { width: 160, length: 256, depth: 0.8, swim: false, flow: 0.65 } }])
  expect(fresh.place).toContain('y=1.5')
  expect(fresh.text).toContain('y=1.5')
  expect(await placeFlood(plan, { ...fresh }, async () => '{"problems":["no prefab"]}')).toContain('Water unconfirmed')
})

it('places one shared light for new ground and respects other lighting owners', async () => {
  const world = { ground: 'journey', lighting: 'night' }
  const layout = { ...design, groundBuilt: true }
  const requests: unknown[] = []
  const call = async (_tool: string, args: Record<string, unknown>) => {
    requests.push(args.request)
    return JSON.stringify({ rootId: '456' })
  }
  expect(await placeLighting({ world }, design, call)).toBe('')
  expect(await placeLighting({ world: { ...world, ground: 'preserve' } }, layout, call)).toBe('')
  expect(await placeLighting({ world: { ...world, lighting: 'preserve' } }, layout, call)).toBe('')
  expect(await placeLighting({ world: { ...world, lighting: 'phase' } }, { ...layout }, call)).toContain('bindSky')
  expect(await placeLighting({ world, models: [{ placePrefab: { slug: 'builtin:sky' } }] }, layout, call)).toContain('planned Sky')
  expect(await placeLighting({ world }, layout, call)).toContain('456')
  expect(requests).toMatchObject([{ slug: 'builtin:sky', params: { mood: 'night', ambient: '#bbcaff', brightness: 1.2 } }])
  expect(layout.text).toContain('Fixed Sky lighting: night')
  expect(layout.place).toContain('Fixed Sky lighting: night')
  const missing = { ...design, groundBuilt: true }
  expect(await placeLighting({ world }, missing, async () => '{}')).toContain('unconfirmed')
  expect(missing.text).toBe('')
})

it('places a single traveling effect on new terrain and leaves custom or existing weather alone', async () => {
  const snow = { kind: 'weather' as const, particles: 'snow' as const, storm: true, outcome: 'Whiteout' }
  const fresh = { ...design, groundBuilt: true, moments: [snow, snow] }
  const requests: unknown[] = []
  const call = async (_tool: string, args: Record<string, unknown>) => {
    requests.push(args.request)
    return JSON.stringify({ rootId: '712', problems: [] })
  }
  expect(await placeWeather({}, { ...fresh, groundBuilt: false }, call)).toBe('')
  expect(await placeWeather({}, { ...fresh, moments: [{ ...snow, particles: undefined }] }, call)).toBe('')
  expect(await placeWeather({}, { ...fresh, moments: [snow, { ...snow, particles: 'rain' }] }, call)).toBe('')
  const prefab = { slug: 'builtin:ambient-particles', params: { effect: 'snow' } }
  expect(await placeWeather({ models: [{ placePrefab: prefab }] }, fresh, call)).toBe('')
  expect(await placeWeather({}, fresh, call)).toContain('712')
  expect(requests).toMatchObject([{ type: 'placePrefab', slug: prefab.slug,
    params: { effect: 'snow', followPlayer: true, spread: 20, density: 3, storm: true } }])
  expect(fresh.text).toContain('Do not draw precipitation')
  expect(await placeWeather({}, fresh, async () => '{"problems":["not placed"]}')).toContain('repair just the weather')
})

it('keeps recovery coordinates when the terrain also places trail markers', async () => {
  const world = { ground: 'journey', trailMarker: 'Bell' }
  const plan = { world, models: [{ into: 'Bell', at: [2, 0, 4], collisions: 'none' }] }
  const origins = [{ ...ridge, radius: 6 }, { ...ridge, radius: 6, name: 'Peak', z: 60 }]
  const layout = { ...design, footprint: { width: 64, depth: 80 }, origins }
  const placed = await placeLandscape(plan, layout, worldGround(plan, layout)!, [], async () =>
    JSON.stringify({ model: 'terrain.glb', notes: ['MarkerSites [[4,2,6]]'] }))
  expect(placed.notes).toContain('1 decorative trail marker')
  expect(placed.notes).toContain('checkpoint returns')
  expect(placed.notes).toContain('Peak')
})

it('shares one decorative model along a journey without copying gameplay or overwriting placements', () => {
  const world = { ground: 'journey', trailMarker: 'Bell' }
  const notes = ['MarkerSites truncated', 'MarkerSites [[4,2,6],[7,3,10],["bad"]]']
  const original = { into: 'Trail beacon 1', at: [9, 0, 12] }
  const bell = { into: 'Bell', at: [2, 0, 4], also: [original] }
  const marked = trailMarkers({ world }, [bell], notes)
  expect(marked).toMatchObject({ count: 2, models: [{ also: [original,
    { into: 'Trail beacon 2', at: [4, 2, 6], collisions: 'none' },
    { into: 'Trail beacon 3', at: [7, 3, 10], collisions: 'none' }
  ] }] })
  expect(bell.also).toEqual([original])
  for (const opts of [{ placePrefab: { slug: 'builtin:task-point' } }, { collisions: 'model' }, { setSize: [4, 4] }])
    expect(trailMarkers({ world }, [{ ...bell, ...opts }], notes)).toBeUndefined()
  expect(trailMarkers({ world: { ...world, ground: 'preserve' } }, [bell], notes)).toBeUndefined()
  expect(trailMarkers({ world }, [bell], Array(32).fill(notes[1]))?.count).toBe(31)
})

const parseTerrain = (code: string) => JSON.parse(JSON.parse(code.split('\n')[0].slice('const ground=addons.terrain(JSON.parse('.length, -2)))

it('builds a level outdoor fork with timed paths, scenic coverage and exits shared with the game', () => {
  const prose = 'Two different ways out of the station.'
  const area = { radius: 12, height: 0, landmark: prose, mood: prose, introduces: prose, gate: '' }
  const paths = [{ from: 'Station', to: 'Dry dock' }, { from: 'Station', to: 'Cranes' }]
  const plan = {
    world: { ground: 'flat', arrival: prose, horizon: prose, reveal: prose, theme: 'desert', seed: 13,
      paths, trees: 0, trailMarker: 'Buoy' },
    game: prose, look: prose, place: prose, screen: prose, loop: prose, content: prose,
    session: prose, feedback: prose, firstTenSeconds: prose,
    models: [{ into: 'Buoy', at: [22, 0, 22], brief: prose }], footprint: { width: 176, depth: 176 },
    areas: [{ ...area, name: 'Station', x: 30, z: 30 }, { ...area, name: 'Dry dock', x: 130, z: 30 },
      { ...area, name: 'Cranes', x: 30, z: 110 }]
  }
  const resolved = resolveCrossings(plan)
  const design = designOf(resolved)
  const terrain = worldGround(resolved, design)!
  expect(parseTerrain(terrain.code)).toMatchObject({ paths, relief: 0, edge: 'open', winding: false, boulders: 0 })
  expect(terrain.code).toContain('ground.markerSites')
  expect(trailMarkers(resolved, plan.models, ['MarkerSites [[60,0,34]]'])?.count).toBe(1)
  expect(destinationModels(resolved, design).map(row => row.area)).toEqual(['Station', 'Dry dock', 'Cranes'])
  expect(design?.text).toContain('Station ↔ Cranes (80 m, ~8.0 s running)')
  expect(design?.place).not.toContain('Dry dock ↔ Cranes')
  const via = { name: 'Signal', action: 'Toggle the lift', landmark: 'Wind sock' }
  const crossing = resolveCrossings({ ...plan, world: { ...plan.world, paths: [{ ...paths[0], via }, paths[1]] } })
  expect(designOf(crossing)?.origins).toContainEqual(expect.objectContaining({ name: 'Signal', x: 80, height: 0 }))
  const preserved = { ...plan, world: { ...plan.world, ground: 'preserve' } }
  expect(destinationModels(preserved, design)).toEqual([])
  expect(worldGround(preserved, design)).toBeUndefined()
  expect(() => worldGround({ ...plan, world: { ...plan.world, paths: paths.slice(1) } }, design)).toThrow('Connect every area')
})

it('estimates a chasing front from the playable route and covers the widest stop', () => {
  const origins = [
    { name: 'Start', x: 88, height: 8, z: 20, radius: 11 },
    { name: 'Gale', x: 44, height: 12, z: 92, radius: 8 },
    { name: 'Lantern', x: 136, height: 10, z: 96, radius: 9 },
    { name: 'Dock', x: 88, height: 14, z: 172, radius: 11 }
  ]
  const route = { kind: 'route' as const, race: true, outcome: 'Reach the dock' }
  const race = { ...design, origins, moments: [route, { kind: 'weather' as const, sweep: true, outcome: 'Storm wall' }] }
  const distances = ['RaceDistances [[0,1,86],[1,3,95],[0,2,94],[2,3,91]]']
  const notes = racePace(race, distances)
  expect(notes).toContain('152 m downrange')
  expect(notes).toContain('114 m across')
  expect(notes).toContain('29 s after GO')
  expect(notes).toContain('["Gale",44,92,6]')
  expect(notes).toContain('return to last checkpoint')
  expect(notes).toContain('Similar distances')
  expect(racePace({ ...race, moments: [route] }, distances)).not.toContain('downrange')
  expect(racePace({ ...race, origins: [...origins.slice(0, 3), { ...origins[3], z: 80 }] }, distances)).not.toContain('downrange')
})

it('reserves checkpoint returns off solid landmarks, including copied models and reversed bridges', () => {
  const origins = [
    { name: 'Start', x: 88, height: 8, z: 20, radius: 11 },
    { name: 'Lantern', x: 136, height: 10, z: 96, radius: 9 },
    { name: 'Dock', x: 88, height: 14, z: 172, radius: 11 }
  ]
  const world = { ground: 'journey', edge: 'sky', paths: [{ from: 'Lantern', to: 'Start' }, { from: 'Lantern', to: 'Dock' }] }
  const shrine = { into: 'Shrine', area: 'Lantern', at: [0, 0, 0] }
  const layout = { ...design, origins }
  const first = recoverySpots({ world, models: [shrine] }, layout)
  const [, x, y, z] = first[0]
  expect(first[0][0]).toBe('Lantern')
  expect(y).toBe(10)
  expect(z).toBeLessThan(96)
  expect(Math.hypot(x - 136, z - 96)).toBeGreaterThan(3)
  expect(Math.hypot(x - 136, z - 96)).toBeLessThan(7)
  const blocked = { ...shrine, also: [{ into: 'Second', at: [x, y, z] }] }
  expect(recoverySpots({ world, models: [blocked] }, layout)[0][3]).toBeGreaterThan(96)
  expect(recoverySpots({ world, models: [{ ...blocked, collisions: 'none' }] }, layout)).toEqual(first)
  expect(recoverySpots({ world: { ...world, ground: 'preserve' } }, layout)).toEqual([])
})

it('shares only measured vent positions and reports a missing row without inventing one', async () => {
  const origins = [
    { name: 'Start', x: 32, height: 2, z: 14, radius: 8 },
    { name: 'Furnace', x: 32, height: 4, z: 52, radius: 7 },
    { name: 'Tower', x: 32, height: 6, z: 109, radius: 10 }
  ]
  const plan = { world: { ground: 'journey' }, models: [] }
  const layout = { ...design, origins, footprint: { width: 64, depth: 128 }, moments: [
    { kind: 'route' as const, race: true, outcome: 'Reach the tower' },
    { kind: 'encounter' as const, trap: 'jet' as const, rowAt: 'furnace', outcome: 'Avoid steam' },
    { kind: 'encounter' as const, trap: 'jet' as const, rowAt: 'Other', outcome: 'Burst' }
  ] }
  const ground = worldGround(plan, layout)!
  expect(parseTerrain(ground.code).jetRows).toEqual(['Furnace'])
  const vents = [[31, 4, 58], [32.5, 4, 58], [34, 4, 58]]
  const notes = ['JetRow [1,', 'JetRow [1,[[0],[1]]]', 'JetRow ' + JSON.stringify([1, vents]), 'JetRow [2,[]]']
  const placed = await placeLandscape(plan, layout, ground, [], async () => JSON.stringify({ model: 'terrain.glb', notes }))
  expect(layout).toMatchObject({ jetRows: [{ area: 'Furnace', vents }] })
  expect(layout.text).toContain(JSON.stringify(vents))
  expect(placed.notes).toContain('No measured vent row at ["other"]')
  expect(placed.models).toEqual([])
})

it('reserves an alternate landing on a separate axis for a trap course', async () => {
  const origins = [
    { name: 'Palm', x: 40, height: 6, z: 70, radius: 10 },
    { name: 'Cliff', x: 42, height: 14, z: 122, radius: 6 },
    { name: 'Fort', x: 88, height: 10, z: 148, radius: 12 }
  ]
  const world = { ground: 'journey' }
  const moments = [
    { kind: 'route' as const, race: 'trial' as const, outcome: 'Reach the fort' },
    { kind: 'encounter' as const, trap: 'swing' as const, outcome: 'Dodge a weight' }
  ]
  const spots = recoverySpots({ world }, { ...design, origins, moments })
  const layout = { ...design, origins, moments, footprint: { width: 112, depth: 176 } }
  const ground = worldGround({ world, models: [] }, layout)!
  const script = ground.code
  expect(parseTerrain(script)).toMatchObject({ raceExits: true })
  expect(script).toContain('addons.note("RaceExit"')
  const notes = ['RaceDistances [[0,1,52],[1,2,54]]', 'RaceExit [1,51,13.7,128,2.8]', 'RaceExit [0,0,0,0,1]', 'RaceExit [1,']
  await placeLandscape({ world, models: [] }, layout, ground, [], async () => JSON.stringify({ model: 'terrain.glb', notes }))
  expect(layout).toMatchObject({ markedExits: true })
  expect(layout.text).toContain('Exit stripes [area,Gate.exit] [["Cliff",{"x":51,"y":13.7,"z":128,"radius":2.8}]]')
  expect(spots.filter(([name]) => name === 'Cliff')).toEqual([['Cliff', 41.86, 14, 118.4], ['Cliff', 45.13, 14, 123.77]])
  const straight = [...origins.slice(0, 2), { ...origins[2], x: 42 }]
  expect(recoverySpots({ world }, { ...design, origins: straight, moments })).toHaveLength(2)
})

it('keeps sky scenery out of the collision mesh and reports only confirmed placements', async () => {
  const world = { ground: 'journey', edge: 'sky', theme: 'snow', seed: 92 }
  const plan = { world, models: [{ into: 'Sky scenery' }] }
  const start = { ...ridge, radius: 6 }
  const layout = { ...design, footprint: { width: 64, depth: 80 }, origins: [start, { ...start, name: 'Peak', z: 60 }] }
  const terrain = worldGround(plan, layout)!
  const calls: unknown[] = []
  const planned = { ...layout }
  const placed = await placeLandscape(plan, planned, terrain, [], async (_, args) => {
    calls.push(args.request)
    return JSON.stringify({ id: '10', model: 'model.glb' })
  })
  expect(calls).toHaveLength(2)
  expect(calls[0]).not.toHaveProperty('skyLayer')
  expect(calls[1]).toMatchObject({ name: 'Sky scenery 2', type: 'buildModel', collisions: 'none', code: expect.stringContaining('addons.skyScenery') })
  expect(terrain).toMatchObject({ skyLayer: { size: [64, 80], areas: layout.origins,
    paths: parseTerrain(terrain.code).paths, seed: 92, theme: 'snow', cameraSide: [0, -52] } })
  const fork = { ...plan, world: { ...world, paths: [{ from: 'Ridge', to: 'Left' }, { from: 'Ridge', to: 'Right' }] } }
  const origins = [start, { ...start, name: 'Left', x: 15, z: 28 }, { ...start, name: 'Right', x: 45, z: 28 }]
  expect(worldGround(fork, { ...layout, origins })).toMatchObject({ skyLayer: { cameraSide: [0, -1.6] } })
  expect(placed.notes).toContain('Entity 10')
  expect(planned.place).toContain('noncolliding')
  expect(planned.place).toContain('checkpoint returns')
  expect(planned.text).toContain('walk out after recovery')
  expect(placed.notes).toContain('checkpoint returns')
  const failed = await placeLandscape(plan, layout, terrain, [], async () => JSON.stringify({ model: 'terrain.glb' }))
  expect(failed.notes).toContain('Could not confirm')
  expect(layout.place).not.toContain('noncolliding')
  expect(worldGround({ ...plan, world: { ...world, skyScenery: false } }, layout)).not.toHaveProperty('skyLayer')
})

it('frames a free-standing group of activities on flat ground without duplicating a set', () => {
  const prose = 'A sunlit work yard beneath the old aqueduct.'
  const plan = { game: prose, look: prose, place: prose, screen: prose, loop: prose, content: prose,
    session: prose, feedback: prose, firstTenSeconds: prose,
    world: { ground: 'flat', arrival: 'Windmill', horizon: 'Staggered roofs', reveal: prose, theme: 'meadow', seed: 3, trees: 0 },
    footprint: { width: 64, depth: 48 }, models: [{ into: 'Valve', at: [38, 0, 31], brief: prose }] }
  const design = designOf(plan)!
  const [set] = destinationModels(plan, design)
  expect(set).toMatchObject({ at: [32, 0, 24], setSize: [64, 48], collisions: 'none' })
  expect(set.brief).toContain('Staggered roofs')
  const notes = layoutNotes([set, ...plan.models], new Map([[set.into, '1'], ['Valve', '2']]), design)
  expect(notes.get(set.into)).toContain('["Valve",6,0,7]')
  expect(destinationModels({ ...plan, models: [...plan.models, set] }, design)).toEqual([])
  expect(destinationModels({ ...plan, world: { ...plan.world, surroundings: false } }, design)).toEqual([])
  expect(destinationModels({ ...plan, world: { ...plan.world, ground: 'preserve' } }, design)).toEqual([])
  expect(destinationModels({ ...plan, models: Array(16).fill(plan.models[0]) }, design)).toEqual([])
})

it('builds a fresh journey from the shared locations and gives the reveal to both writers', () => {
  const prose = 'The tower rises behind the floodgates at the mouth of the valley.'
  const world = { ground: 'journey', arrival: 'A turning water wheel', horizon: 'A stepped aqueduct',
    reveal: 'Draining the valley exposes an alternate path', seed: 3, theme: 'autumn', trees: 60 }
  const area = { landmark: prose, mood: prose, introduces: prose, gate: '', radius: 12 }
  const plan = {
    world, game: prose, look: prose, place: prose, screen: prose, loop: prose, content: prose,
    session: prose, feedback: prose, firstTenSeconds: prose,
    moments: [{ kind: 'route', outcome: prose, requested: true }],
    models: [{ into: 'Mill', at: [22, 0, 22], brief: prose }],
    footprint: { width: 144, depth: 176 },
    areas: [{ ...area, name: 'Harbor', x: 22, z: 22, height: 0 }, { ...area, name: 'Lock', x: 110, z: 150, height: 22 }]
  }
  const draft = planDraft()
  draft.reset(STARTER_SITE)
  expect(() => draft.prepare({ ...plan, world: null })).toThrow('expandable starter meadow')
  const design = designOf(draft.prepare({ retry: true, world }))
  const haunted = { ...plan, world: { ...world, theme: 'spooky' } }
  expect(draft.prepare(haunted)).toMatchObject({ world: { lighting: 'night' } })
  expect(draft.prepare({ ...haunted, world: { ...haunted.world, lighting: 'phase' } })).toMatchObject({ world: { lighting: 'phase' } })
  const marked = draft.prepare({ ...plan, world: { ...world, trailMarker: 'Mill' } })
  expect(worldGround(marked, design)?.code).toContain('ground.markerSites')
  expect(worldGround(plan, design)?.code).not.toContain('ground.markerSites')
  const extra = destinationModels(plan, design)
  expect(extra.map(m => m.area)).toEqual(['Harbor', 'Lock'])
  expect(extra[0].face).toEqual([-88, -128])
  expect(extra[0].brief).toContain('[[0,12]]')
  expect(extra[1].brief).toContain('[[0,-12]]')
  const bend = destinationModels(plan, { ...design!, origins: [...design!.origins!, { ...ridge, x: 126, z: 139 }] })
  expect(bend[1].brief).toContain('[[0,-12],[12,0]]')
  const layout = layoutNotes([...extra, { into: 'Marker', at: [24.2, 0, 25.2] }],
    new Map([...extra.map(m => m.into), 'Marker'].map(name => [name, name])), design)
  expect(layout.get(extra[0].into)).toContain('["Marker",0,0,3.883]')
  const authored = { ...plan, models: [{ ...plan.models[0], setSize: [12, 12] }] }
  expect(destinationModels(authored, design).map(m => m.area)).toEqual(['Lock'])
  expect(destinationModels({ ...plan, world: { ...world, ground: 'preserve' } }, design)).toEqual([])
  draft.reset()
  expect(draft.prepare(haunted)).not.toHaveProperty('world.lighting')
  expect(draft.prepare({ ...plan, world: null })).toMatchObject({ world: null })
  for (const text of [design?.text, design?.place])
    for (const cue of [world.arrival, world.horizon, world.reveal]) expect(text).toContain(cue)
  const ground = worldGround(plan, design)
  expect(ground).toMatchObject({ starterGround: plan.footprint, position: { x: 0, y: 0, z: 0 } })
  expect(ground?.code).toContain('Trail')
  expect(ground?.code).toContain('autumn')
  const features = [{ kind: 'spire', x: 58, z: 102, radius: 8, height: 26 }]
  const shaped = draft.prepare({ ...plan, world: { ...world, features, relief: 7, edge: 'drop', style: 'terraces' } })
  const landscape = worldGround(shaped, designOf(shaped))
  const marsh = draft.prepare({ ...plan, world: { ...world, flooded: true }, areas: plan.areas.map(a => ({ ...a, height: 3 })) })
  expect(parseTerrain(worldGround(marsh, designOf(marsh))!.code).floodLevel).toBe(2.5)
  const sky = { ...plan, world: { ...world, edge: 'sky' }, areas: plan.areas.map(a => ({ ...a, height: 15 })) }
  const floating = draft.prepare(sky)
  expect(parseTerrain(worldGround(floating, designOf(floating))!.code)).toMatchObject({ skyIslands: true, trees: 0 })
  expect(worldGround(floating, designOf(floating))!.code).toContain('BridgeLandings')
  const sites = ['BridgeLandings [[0,57.24,15.03,90.54]]', 'BridgeLandings [[1,', 'BridgeLandings [[3,0,0,0]]']
  expect(bridgeLandings(floating, sites)).toContain('[["Harbor","Lock",57.24,15.03,90.54]]')
  expect(bridgeLandings({ ...sky, world: { ...sky.world, paths: [{ from: 'Lock', to: 'Harbor' }] } }, sites))
    .toContain('[["Lock","Harbor",57.24,15.03,90.54]]')
  expect(bridgeLandings(floating, sites.slice(1))).toBe('')
  expect(bridgeLandings(plan, sites)).toBe('')
  expect(designOf(floating)?.place).toContain('solid bridges')
  expect(designOf(floating)?.text).toContain('safe unlocked landing')
  expect(destinationModels(floating, designOf(floating))[0].brief).toContain('within 11.5 m of local [0,0]')
  expect(extra[0].brief).not.toContain('midair')
  expect(() => worldGround(floating, design)).toThrow('height and radius')
  const near = { ...sky, areas: [sky.areas[0], { ...sky.areas[1], x: 48, z: 22 }] }
  expect(() => worldGround(near, designOf(near))).toThrow('air between')
  const via = { name: 'Waterwheel', landmark: 'A turning wheel', action: 'Catch a lift or open the sluice for the next player.' }
  const link = { from: 'Harbor', to: 'Lock', via }
  const withStop = { ...plan, world: { ...world, paths: [link] } }
  const resolved = resolveCrossings(draft.prepare(withStop))
  const crossing = designOf(resolved)!
  expect(crossing.origins?.[1]).toMatchObject({ name: via.name, x: 66, z: 86, height: 11, radius: 10 })
  expect(crossing.text).toContain(via.action)
  expect(destinationModels(resolved, crossing)[1].brief).toContain(via.landmark)
  expect(parseTerrain(worldGround(resolved, crossing)!.code).paths).toEqual([
    { from: 'Harbor', to: 'Waterwheel' }, { from: 'Waterwheel', to: 'Lock' }
  ])
  expect(withStop.areas).toHaveLength(2)
  expect(resolveCrossings(resolved)).toBe(resolved)
  expect(() => resolveCrossings({ ...withStop, world: { ...world, paths: [{ ...link, via: { ...via, name: 'harbor' } }] } })).toThrow(/unique/)
  expect(() => resolveCrossings({ ...withStop, areas: [...plan.areas.slice(0, 1), { ...plan.areas[1], x: 60, z: 22 }] })).toThrow(/open trail/)
  expect(resolveCrossings({ ...withStop, world: { ...withStop.world, ground: 'preserve' } })).toEqual(expect.objectContaining({ areas: plan.areas }))
  const twilight = { ...world, theme: 'spooky' }
  for (const [setting, enabled] of [[twilight, true], [{ ...twilight, nightTrails: false }, false], [world, false], [{ ...world, nightTrails: true }, true]] as const) {
    const prepared = draft.prepare({ ...plan, world: setting })
    expect(parseTerrain(worldGround(prepared, designOf(prepared))!.code).nightTrails).toBe(enabled)
  }
  expect(parseTerrain(landscape!.code)).toMatchObject({
    features, edge: 'drop', style: 'terraces', relief: 7, sightline: ['Harbor', 'Lock']
  })
  expect(designOf(shaped)?.place).toContain('spire')
  const paths = [{ from: 'Harbor', to: 'Lock' }, { from: 'Mill', to: 'Harbor' }]
  const fork = { ...plan, areas: [...plan.areas, { ...area, name: 'Mill', x: 90, z: 22, height: 0 }],
    world: { ...world, paths } }
  const branched = designOf(draft.prepare(fork))!
  expect(parseTerrain(worldGround(fork, branched)!.code)).toMatchObject({
    paths, winding: true, clearTrailViews: true, sightline: ['Harbor', 'Lock', 'Mill']
  })
  expect(branched.text).not.toContain('via areas')
  expect(branched.place).toContain('Mill ↔ Harbor')
  const race = { ...branched, moments: [{ kind: 'route' as const, race: true, outcome: 'Run for the mill' }] }
  const course = { ...plan, moments: race.moments, areas: [plan.areas[0], { ...area, x: 36, z: 88, height: 9, name: 'Weir' },
    { ...area, x: 96, z: 58, height: 5, name: 'Mill' }, plan.areas[1]], world: { ...world, paths: [
    { from: 'Mill', to: 'Harbor' }, { from: 'Harbor', to: 'Weir' }, { from: 'Mill', to: 'Lock' }, { from: 'Lock', to: 'Weir' }
  ] } }
  const signposted = worldGround(course, designOf(course))!
  expect(parseTerrain(signposted.code).pennants).toEqual(['Harbor', 'Mill', 'Weir'])
  expect(signposted.code).toContain('if(ground.pennants) addons.note("RacePennants")')
  expect(worldGround(course, designOf({ ...course, moments: plan.moments }))!.code).not.toContain('pennants')
  const linear = { ...fork, world: { ...world, paths: [paths[0], { from: 'Lock', to: 'Mill' }] } }
  const raced = worldGround(linear, race)!
  expect(parseTerrain(raced.code).sightline).toEqual(['Harbor', 'Lock', 'Mill'])
  expect(parseTerrain(raced.code).raceTrails).toBe(true)
  expect(parseTerrain(worldGround(linear, branched)!.code).raceTrails).toBeUndefined()
  expect(parseTerrain(worldGround(linear, branched)!.code).gradedTrails).toBe(true)
  const trial = { ...branched, moments: [{ kind: 'route' as const, race: 'trial' as const, outcome: 'Beat your best' }] }
  expect(parseTerrain(worldGround(linear, trial)!.code).raceTrails).toBe(true)
  const obstacle = { ...branched, moments: [{ kind: 'encounter' as const, trap: 'swing' as const, outcome: 'Dodge' }] }
  expect(parseTerrain(worldGround(linear, obstacle)!.code).raceTrails).toBe(true)
  expect(raced.code).toContain('RaceDistances')
  const lengths = ['RaceDistances [[1,0,41],[2,1,60],[0,2,100]]']
  expect(racePace(race, lengths)).toContain('Mill 100 m (~10.0 s running), Lock 101 m')
  expect(racePace(race, lengths)).toContain('Similar distances')
  const laterFork = { ...race, origins: ['Start', 'Gate', 'Ramp', 'Lift', 'Goal'].map((name, x) => ({ name, x, height: 0, z: 0 })) }
  const [start, gate, ramp, lift, goal] = laterFork.origins
  expect(raceFork(laterFork.origins, [[gate, start], [lift, gate], [ramp, gate], [ramp, goal], [goal, lift]]))
    .toEqual(['Gate', 'Lift', 'Ramp'])
  expect(raceFork(laterFork.origins, [[gate, start], [lift, gate], [ramp, gate], [goal, lift]])).toBeUndefined()
  const reversed = ['RaceDistances [[1,0,45],[3,1,25],[2,1,40],[2,4,20],[4,3,55]]']
  expect(racePace(laterFork, reversed)).not.toContain('gold sun')
  expect(racePace(laterFork, [...reversed, 'RacePennants'])).toContain('Lift with a gold sun and Ramp with a cyan moon')
  expect(racePace(laterFork, ['RaceDistances [[1,0,45],[1,2,40],[1,3,25],[4,2,20],[3,4,55]]']))
    .toContain('Ramp 105 m (~10.5 s running), Lift 125 m')
  expect(racePace(race, ['RaceDistances [[0,1,1],[0,2,100]]'])).not.toContain('Lock')
  expect(racePace(race, ['RaceDistances [[1,'])).toBe('')
  expect(racePace(branched, lengths)).toBe('')
  const opening = { spawn: [22, 0, 16], stand: [90, 0, 22], entity: 'Mill' }
  const [arrival] = destinationModels(fork, { ...branched, moments: [{ ...branched.moments![0], opening }] })
  expect(arrival.face).toEqual([0, -6])
  expect(arrival.brief).toContain('[12,0]')
  const buildPaths = (paths: unknown[]) => worldGround({ ...fork, world: { ...world, paths } }, branched)
  expect(() => buildPaths([paths[0]])).toThrow('Connect every area')
  expect(() => buildPaths([...paths, { from: 'Harbor', to: 'Mill' }])).toThrow('only once')
  expect(() => buildPaths([{ from: 'Mill', to: 'Missing' }])).toThrow('two different')
  const island = { ...plan, world: { ...world, theme: 'tropical' } }
  expect(parseTerrain(worldGround(island, design)!.code)).toMatchObject({ edge: 'rim', grove: 'Lock', understory: true })
  const beach = { ...island, world: { ...island.world, understory: false } }
  expect(parseTerrain(worldGround(beach, design)!.code)).not.toHaveProperty('grove')
  expect(parseTerrain(worldGround(beach, design)!.code).understory).toBe(false)
  expect(() => worldGround({ ...plan, world: { ...world, edge: 'sea' } }, design)).toThrow('island clearing')
  expect(() => worldGround({ ...plan, world: { ...world, features: [{ ...features[0], z: 180 }] } }, design)).toThrow('feature centers')
  expect(worldGround({ ...plan, models: undefined }, design)).toBeUndefined()
  expect(worldGround({ ...plan, world: { ...world, ground: 'preserve' } }, design)).toBeUndefined()
  expect(() => worldGround(plan, { ...design!, origins: [ridge, { ...ridge, name: 'West', x: 34, height: 25 }] })).toThrow('farther apart')
  const level = { ...plan, areas: [], world: { ...world, ground: 'flat' } }
  const flat = worldGround(level, designOf(level))
  expect(flat?.code).toContain('relief')
  expect(parseTerrain(flat!.code)).toMatchObject({ edge: 'open', relief: 0, trees: 0, paths: [] })
  expect(flat?.code).not.toContain('Trail')
})

it('allows a rejected play plan to add the missing decision without repeating art or retaining a different genre', () => {
  const prose = 'A dark glass stage with lanterns at the entrance.'
  const fields = ['game', 'look', 'place', 'screen', 'loop', 'content', 'session', 'feedback', 'firstTenSeconds']
  const play = { kind: 'investment', first: 'Light a fire', turn: 'Fire pottery', later: 'Trade', cue: 'Glowing kiln' }
  const plan = { play, moments: [{ kind: 'signals', requested: true, outcome: prose }],
    ...Object.fromEntries(fields.map(field => [field, prose])), footprint: { width: 24, depth: 24 } }
  const draft = planDraft()
  draft.rejectBeforeDispatch(plan, 'Missing tradeoff')
  const tradeoff = 'Sell or use the pot to store rain'
  expect(draft.prepare({ retry: true, play: { tradeoff } })).toMatchObject({ play: { ...play, tradeoff } })
  draft.rejectBeforeDispatch(plan, 'Change kind')
  expect(() => draft.prepare({ retry: true, play: { kind: 'atmosphere' } })).toThrow('play')
})

it('asks a fresh game for a playable change after winning before scheduling jobs', () => {
  const prose = 'A dark glass stage with lanterns at the entrance.'
  const fields = ['game', 'look', 'place', 'screen', 'loop', 'content', 'session', 'feedback', 'firstTenSeconds']
  const modules = { contract: 'Signal the next note', files: [{ path: 'src/scripts/Song.ts', job: 'Play the notes' }] }
  const play = { kind: 'puzzle', first: 'Tap a drum', turn: 'Learn the beat', later: 'Lead a chorus', cue: 'Lights flash' }
  const plan = { modules, play, moments: [{ kind: 'signals', requested: true, outcome: prose }],
    ...Object.fromEntries(fields.map(field => [field, prose])), footprint: { width: 24, depth: 24 } }
  const draft = planDraft()
  draft.reset(STARTER_SITE)
  expect(() => draft.prepare(plan)).toThrow('play.afterWin')
  const afterWin = { win: 'Play 3 notes', unlock: 'Control lighting', next: 'Play 5 notes',
    rule: 'Keep the stage lit while playing. Relight after a miss', cue: 'Spotlight reveals switches', mastery: 'Record a duet' }
  expect(() => draft.prepare({ retry: true, play: { afterWin } })).toThrow('higher count')
  const good = { ...afterWin, next: 'Conduct a duet in the dark' }
  expect(() => draft.prepare({ retry: true, play: { afterWin: good } })).toThrow('play.routes')
  const sequence = 'One sound becomes a clue for the next interval'
  expect(() => draft.prepare({ retry: true, play: { sequence } })).toThrow('play.adaptation')
  const adaptation = { miss: 'A solo beat leaves the chorus dark', action: 'Light the stage between drum beats', masteryMiss: 'Even a flawless live duet leaves no recording' }
  const result = designOf(draft.prepare({ retry: true, play: { adaptation } }))
  expect(result?.direction?.rules).toContain('winsByAdaptation')
  expect(result?.direction?.rules).toContain(sequence)
  expect(result?.direction?.rules).toContain(good.rule)
  expect(result?.direction?.art).toContain(good.cue)
  expect(result?.direction?.review).toContain(good.next)
  expect(() => draft.prepare({ ...plan, play: { ...play, afterWin } })).toThrow('higher count')
  expect(() => draft.prepare({ retry: true, play: { ending: 'A single short recital was requested' } })).toThrow('quote')
  draft.reset(STARTER_SITE, 'Make a game with a single short recital')
  const ending = 'Finish after the "single short recital"'
  expect(() => draft.prepare({ ...plan, play: { ...play, afterWin } })).toThrow('higher count')
  const short = draft.prepare({ retry: true, play: { ending } })
  expect(short).not.toHaveProperty('play.afterWin')
  expect(short).toMatchObject({ play: { kind: 'puzzle' } })
  expect(draft.prepare({ ...plan, play: { ...play, kind: 'atmosphere' } })).toBeDefined()
  draft.reset()
  expect(draft.prepare(plan)).toBeDefined()
})

it('keeps earned milestones in discovery games and scopes finite endings to the current turn', () => {
  const phrase = 'A workshop in a meadow full of wind chimes.'
  const play = { kind: 'discovery', first: 'Tune one chime', turn: 'Earn a title', later: 'Lead a concert', cue: 'Stage lights' }
  const plan = { play, modules: { contract: 'Ring a chime', files: [{ path: 'src/scripts/Song.ts', job: 'Ring it' }] },
    moments: [{ kind: 'signals', requested: true, outcome: phrase }], footprint: { width: 24, depth: 24 },
    ...Object.fromEntries(['game', 'look', 'place', 'screen', 'loop', 'content', 'session', 'feedback', 'firstTenSeconds'].map(k => [k, phrase])) }
  const draft = planDraft()
  const ending = 'Stop after “una sola canción”'
  draft.reset(STARTER_SITE, 'Tocar una sola canción')
  expect(designOf(draft.prepare({ ...plan, play: { ...play, ending } }))?.direction?.continuation).toBe('finite')
  draft.reset(STARTER_SITE, 'Make a music discovery game')
  expect(() => draft.prepare({ ...plan, play: { ...play, ending } })).toThrow('quote')
  expect(() => draft.prepare({ retry: true, play: { ending: 'Collect all titles' } })).toThrow('play.afterWin')
  const ongoing = 'Keep mixing the bells'
  expect(() => draft.prepare({ retry: true, play: { ongoing } })).toThrow('play.revisit')
  const free = draft.prepare({ retry: true, play: { turn: 'Choose the scale', revisit: 'Try different harmonies' } })
  expect(free).not.toHaveProperty('play.ending')
  expect(designOf(free)?.direction?.rules).toContain(ongoing)
  expect(designOf(free)?.direction?.review).toContain('free play')
  expect(() => draft.prepare({ ...plan, play: { ...play, ongoing, ending, revisit: 'Improvise' } })).toThrow('play.ongoing')
  const sequence = 'One melody teaches the next'
  const afterWin = { win: 'Learn the tune', unlock: 'Second bell', next: 'Perform a duet', rule: 'Alternate bells', cue: 'Flashing lights', mastery: 'Improvise the chorus' }
  const adaptation = { miss: 'Playing solo', action: 'Switch bells at the bridge', masteryMiss: 'A perfect single melody still leaves the harmony silent' }
  const repaired = draft.prepare({ retry: true, play: { afterWin, sequence, adaptation } })
  expect(repaired).not.toHaveProperty('play.ongoing')
  expect(repaired).not.toHaveProperty('play.ending')
  expect(designOf(repaired)?.direction?.continuation).toBe('sequence')
})
