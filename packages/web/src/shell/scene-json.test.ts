import { expect, it } from 'vitest'
import { applyAssistantSettings, applySettings, compositeFixes, extractSettings, parseSceneJson, previewLayout, saveSettings, spawnWorldPosition } from './scene-json'

const raw = { display: { title: 'Tower' }, scene: { parcels: ['0,0'], base: '0,0' }, main: 'bin/index.js' }

it('refreshes the preview when landscape visibility changes on the same parcels', () => {
  const closed = applyAssistantSettings(raw, { landscapeTerrain: false })
  expect(previewLayout(closed)).not.toEqual(previewLayout(raw))
  expect(previewLayout(applyAssistantSettings(closed, { title: 'Valley' }))).toEqual(previewLayout(closed))
  expect(previewLayout(applyAssistantSettings(closed, { landscapeTerrain: true }))).toEqual(previewLayout(raw))
})

it('hides the surrounding landscape for a closed map and preserves it on later edits', () => {
  const enclosed = applyAssistantSettings(raw, { landscapeTerrain: false })
  expect(enclosed).toEqual({ ...raw, landscapeTerrain: false })
  expect(applyAssistantSettings(enclosed, { title: 'Valley' }).landscapeTerrain).toBe(false)
  expect(() => applyAssistantSettings(raw, { landscapeTerrain: 'false' })).toThrow('landscapeTerrain')
})

it('lets the assistant grow the scene into one connected area, keeping its base and the rest of scene.json', () => {
  expect(applyAssistantSettings(raw, { parcels: ['0,0', '1,0', '0,1', '1,1'] })).toEqual({
    display: { title: 'Tower' }, scene: { parcels: ['0,0', '1,0', '0,1', '1,1'], base: '0,0' }, main: 'bin/index.js'
  })
  expect(applyAssistantSettings(raw, { parcels: ['5,5', '5,6'] }).scene).toEqual({ parcels: ['5,5', '5,6'], base: '5,5' })
  expect(() => applyAssistantSettings(raw, { parcels: ['0,0', '2,0'] })).toThrow('connected')
  expect(() => applyAssistantSettings(raw, { parcels: ['0,0', '1,0'], base: '3,3' })).toThrow('base')
  expect(() => applyAssistantSettings(raw, { parcels: ['0,0', '0,0'] })).toThrow('duplicates')
  expect(() => applyAssistantSettings(raw, { parcels: 'everything' })).toThrow('parcels')
})

it('fits a metre rectangle to the original base, preserving the existing order and shape', () => {
  const start = { ...raw, scene: { parcels: ['-4,8', '-4,7', '-3,8'], base: '-4,8', label: 'garden' } }
  const settings = { fitArea: { width: 32, depth: 24, x: -16, z: -8 } }
  const expanded = applyAssistantSettings(start, settings)
  expect(expanded.scene).toEqual({
    ...start.scene, parcels: ['-4,8', '-4,7', '-3,8', '-5,7', '-5,8']
  })
  expect(applyAssistantSettings(expanded, settings)).toBe(expanded)
  expect(start.scene.parcels).toHaveLength(3)
})

it('expands a starter meadow to a 512 m world without losing its original parcels', () => {
  const starter = applyAssistantSettings(raw, { fitArea: { width: 64, depth: 64 } })
  const world = applyAssistantSettings(starter, { fitArea: { width: 512, depth: 512 } })
  expect(world.scene?.parcels).toHaveLength(1024)
  expect(world.scene?.parcels?.slice(0, 16)).toEqual(starter.scene?.parcels)
  expect(world.scene?.parcels).toContain('31,31')
  expect(world.scene?.base).toBe('0,0')
  expect(() => applyAssistantSettings(starter, { fitArea: { width: 528, depth: 512 } })).toThrow('needs 1056 parcels')
  expect(() => applyAssistantSettings(world, { fitArea: { width: 16, depth: 16, x: -16 } })).toThrow('needs 1025 parcels')
})

it('fits inside a layout that is already over the limit, without growing it', () => {
  const parcels = Array.from({ length: 1056 }, (_, i) => `${i % 33},${Math.floor(i / 33)}`)
  const start = { scene: { parcels, base: '0,0' } }
  expect(applyAssistantSettings(start, { fitArea: { width: 528, depth: 512 } })).toBe(start)
})

it('includes just the cells touched by the half-open footprint, including fractional boundaries', () => {
  expect(applyAssistantSettings(raw, { fitArea: { width: 16, depth: 16 } })).toBe(raw)
  expect(applyAssistantSettings(raw, { fitArea: { width: 0.5, depth: 16, x: 15.75 } }).scene?.parcels).toEqual(['0,0', '1,0'])
  expect(applyAssistantSettings(raw, { fitArea: { width: 480, depth: 48 } }).scene?.parcels).toHaveLength(90)
  expect(applyAssistantSettings(raw, {
    fitArea: { width: 4, depth: 4 }, permissions: ['USE_FETCH']
  }).requiredPermissions).toEqual(['USE_FETCH'])
})

it('preserves imported parcel identifiers in a fit', () => {
  const start = { scene: { parcels: ['00,-0'], base: '00,-0' } }
  expect(applyAssistantSettings(start, { fitArea: { width: 32, depth: 16 } }).scene).toEqual({
    parcels: ['00,-0', '1,0'], base: '00,-0'
  })
})

it('rejects conflicting, disconnected, oversized and unrepresentable fits', () => {
  const area = { width: 16, depth: 16 }
  expect(() => applyAssistantSettings(raw, { fitArea: area, base: '0,0' })).toThrow('separately')
  expect(() => applyAssistantSettings(raw, { fitArea: area, parcels: ['0,0'] })).toThrow('separately')
  expect(() => applyAssistantSettings(raw, { fitArea: { ...area, x: 32 } })).toThrow('connected')
  expect(() => applyAssistantSettings(raw, { fitArea: { ...area, x: 1e60 } })).toThrow('representable')
  expect(() => applyAssistantSettings(raw, { fitArea: { ...area, width: 1e14 } })).toThrow('over the 1024')
  expect(() => applyAssistantSettings(raw, { fitArea: { width: 3200, depth: 1600 } })).toThrow('needs 20000 parcels')
  expect(() => applyAssistantSettings({ scene: { parcels: ['1,1'] } }, { fitArea: area })).toThrow('existing base')
  for (const fitArea of [null, [], { ...area, depth: 0 }, { ...area, x: null }, { ...area, x: NaN }, { ...area, z: Infinity }, { width: 5 }]) {
    expect(() => applyAssistantSettings(raw, { fitArea })).toThrow('fitArea')
  }
})

it('fixes a composite holding the inspector default metadata from scene.json, not the other way round', async () => {
  const scene = new TextEncoder().encode(JSON.stringify({ display: { title: 'Tower' }, scene: { parcels: ['0,0', '1,0'], base: '0,0' } }))
  const composite = new TextEncoder().encode(JSON.stringify({
    version: 1,
    components: [{ name: 'inspector::SceneMetadata-v5', jsonSchema: {}, data: { '0': { json: { name: 'Test Scene', layout: { base: { x: 0, y: 0 }, parcels: [{ x: 0, y: 0 }] } } } } }]
  }))
  const at = (path: string, bytes: Uint8Array | undefined) => (p: string) => p === path ? bytes : undefined
  const fixes = await compositeFixes(scene, at('assets/scene/main.composite', composite))
  expect(fixes.map(([path]) => path)).toEqual(['assets/scene/main.composite'])
  const meta = JSON.parse(new TextDecoder().decode(fixes[0][1])).components[0].data['0'].json
  expect(meta.name).toBe('Tower')
  expect(meta.layout.parcels).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }])
  expect(await compositeFixes(scene, at('assets/scene/main.composite', fixes[0][1]))).toEqual([])
  expect(await compositeFixes(undefined, at('assets/scene/main.composite', composite))).toEqual([])
  expect(await compositeFixes(scene, () => undefined)).toEqual([])
  // a project with its composite at a legacy path is fixed there
  expect((await compositeFixes(scene, at('main.composite', composite))).map(([path]) => path)).toEqual(['main.composite'])
})

it('renames the scene for the assistant, keeping the rest of display, and refuses an empty or overlong name', () => {
  const raw = { display: { title: 'my scene', navmapThumbnail: 'assets/images/thumbnail-1.jpg' } }
  expect(applyAssistantSettings(raw, { title: '  Rooftop Rush ' }).display).toEqual({ title: 'Rooftop Rush', navmapThumbnail: 'assets/images/thumbnail-1.jpg' })
  expect(applyAssistantSettings(raw, { title: 'my scene' })).toBe(raw)
  expect(applyAssistantSettings(raw, { title: 'Roof\u202eTop\n' }).display?.title).toBe('RoofTop')
  expect(applyAssistantSettings(raw, { title: 'Rooftop Rush', thumbnailPath: 'assets/images/thumbnail-2.jpg' }).display)
    .toEqual({ title: 'Rooftop Rush', navmapThumbnail: 'assets/images/thumbnail-2.jpg' })
  for (const title of ['', '   ', 7, 'x'.repeat(101)]) expect(() => applyAssistantSettings(raw, { title })).toThrow('title')
})

it('saves only what the creator changed in Scene settings, over what scene.json holds by then', () => {
  const opened = { display: { title: 'My Scene' }, scene: { parcels: ['0,0'], base: '0,0' }, spawnPoints: [{ name: 'Start', default: true, position: { x: 8, y: 0, z: 8 } }] }
  const loaded = extractSettings(opened)
  // with the dialog open, the assistant names the scene, grows its land and moves its spawn
  const now = applyAssistantSettings(opened, { title: 'Coin Rush', parcels: ['0,0', '1,0'], spawnPoints: [{ name: 'Start', position: { x: 20, y: 0, z: 8 } }] })
  const save = (edited: typeof loaded) => applySettings(now, edited, loaded)

  const described = save({ ...loaded, description: 'Find the coins' })
  expect(described.display).toEqual({ title: 'Coin Rush', description: 'Find the coins' })
  expect(described.scene).toEqual({ parcels: ['0,0', '1,0'], base: '0,0' })
  expect(described.spawnPoints).toEqual(now.spawnPoints)

  // what they did change is theirs: the parcels with their base, whichever of the two they touched
  const moved = save({ ...loaded, title: 'Coin Dash', parcels: ['0,0', '0,1'], base: '0,1' })
  expect(moved.display?.title).toBe('Coin Dash')
  expect(moved.scene).toEqual({ parcels: ['0,0', '0,1'], base: '0,1' })
})

it('saves a spawn with the land it was placed on, so it does not end outside the scene', () => {
  const at = (x: number) => [{ name: 'Start', default: true, position: { x, y: 0, z: 8 } }]
  const opened = { scene: { parcels: ['0,0'], base: '0,0' }, spawnPoints: at(8) }
  const loaded = extractSettings(opened)
  const saved = (assistant: Parameters<typeof applyAssistantSettings>[1], creator: Partial<typeof loaded>) => {
    const { scene, spawnPoints } = applySettings(applyAssistantSettings(opened, assistant), { ...loaded, ...creator }, loaded)
    return { parcels: scene?.parcels, base: scene?.base, spawnPoints }
  }
  const grown = { parcels: ['0,0', '1,0'], spawnPoints: at(20) }

  // the assistant's spawn at x 20 stands on 1,0: land of the creator's without it takes their own spawn, land with it keeps the assistant's
  expect(saved(grown, { parcels: ['0,0', '0,1'] })).toEqual({ parcels: ['0,0', '0,1'], base: '0,0', spawnPoints: at(8) })
  expect(saved(grown, { parcels: ['0,0', '1,0', '2,0'] })).toEqual({ parcels: ['0,0', '1,0', '2,0'], base: '0,0', spawnPoints: at(20) })
  expect(saved({ spawnPoints: at(4) }, { parcels: ['0,0', '0,1'] }).spawnPoints).toEqual(at(4))
  // the other way round: a spawn the creator placed stays on grown land, and brings its own back once the base is another
  expect(saved(grown, { spawnPoints: at(12) })).toEqual({ parcels: ['0,0', '1,0'], base: '0,0', spawnPoints: at(12) })
  expect(saved({ parcels: ['0,0', '1,0'], base: '1,0' }, { spawnPoints: at(12) })).toEqual({ parcels: ['0,0'], base: '0,0', spawnPoints: at(12) })
})

it('refuses land and spawn points that leave a spawn outside the scene, from the dialog and from the assistant', () => {
  const at = (x: number, z = 8) => [{ name: 'Start', default: true, position: { x, y: 0, z } }]
  const scene = (parcels: string[], base: string, spawnPoints: ReturnType<typeof at>) => ({ display: { title: 'Tower' }, scene: { parcels, base }, spawnPoints })
  const save = (from: ReturnType<typeof scene>, change: Partial<ReturnType<typeof extractSettings>>) => {
    const loaded = { ...extractSettings(from), thumbnail: null }
    let problem: string | null = null
    const next = saveSettings(from, { ...loaded, ...change }, loaded, (why) => (problem = why))
    return problem ?? next
  }
  const two = scene(['4,7', '5,7'], '4,7', at(20))

  // 20 m east of the base's corner is parcel 5,7: off it, or without it, the save says which parcel the spawn is on
  for (const [change, parcel] of [[{ spawnPoints: at(40) }, '6,7'], [{ spawnPoints: at(8, -1) }, '4,6'], [{ parcels: ['4,7'] }, '5,7'], [{ base: '5,7' }, '6,7']] as const) {
    const problem = `Spawn point "Start" stands on parcel ${parcel}, which is not one of the scene’s parcels`
    expect(save(two, { ...change } as Partial<ReturnType<typeof extractSettings>>)).toBe(problem)
    expect(() => applyAssistantSettings(two, { ...change })).toThrow(problem)
  }
  expect(save(two, { parcels: ['4,7'], spawnPoints: at(8) })).toMatchObject({ scene: { parcels: ['4,7'] }, spawnPoints: at(8) })
  expect(applyAssistantSettings(two, { parcels: ['4,7', '4,8'], spawnPoints: at(8, 20) }).spawnPoints).toEqual(at(8, 20))

  // a scene saved with its spawn outside can still be renamed, moved whole, and put right
  const lost = scene(['0,0'], '0,0', at(40))
  expect(save(lost, { title: 'Keep' })).toMatchObject({ display: { title: 'Keep' } })
  expect(save(lost, { parcels: ['9,9'], base: '9,9' })).toMatchObject({ scene: { base: '9,9' } })
  expect(applyAssistantSettings(lost, { title: 'Keep' }).display?.title).toBe('Keep')
  expect(applyAssistantSettings(lost, { spawnPoints: at(8) }).spawnPoints).toEqual(at(8))
  // and does not let another point follow the lost one out
  const second = (x: number) => [...at(40), { ...at(x)[0], name: 'Back door', default: false }]
  expect(save(scene(['0,0'], '0,0', second(8)), { spawnPoints: second(40) })).toContain('Spawn point "Back door" stands on parcel 2,0')
})

it('does not let the assistant grow a guest\'s scene past the square a shared world gives it', () => {
  const guest = (from: typeof raw, settings: Record<string, unknown>) => applyAssistantSettings(from, settings, undefined, 10)
  expect(guest(raw, { fitArea: { width: 160, depth: 160 } }).scene?.parcels).toHaveLength(100)
  expect(() => guest(raw, { fitArea: { width: 200, depth: 48 } })).toThrow('would span 13×3 parcels')
  expect(() => guest(raw, { fitArea: { width: 200, depth: 48 } })).toThrow('fits in 10×10 (160 × 160 m)')
  const row = (length: number): string[] => Array.from({ length }, (_, x) => `${x},0`)
  expect(() => guest(raw, { parcels: row(11) })).toThrow('would span 11×1 parcels')
  // land the creator laid out themselves stays, and can be filled in, but is not widened
  const wide = { ...raw, scene: { parcels: row(12), base: '0,0' } }
  expect(guest(wide, { fitArea: { width: 192, depth: 32 } }).scene?.parcels).toHaveLength(24)
  expect(() => guest(wide, { fitArea: { width: 208, depth: 16 } })).toThrow('would span 13×1 parcels')
  // an account that can own a world is held only to what the assistant may grow
  expect(applyAssistantSettings(raw, { fitArea: { width: 200, depth: 48 } }).scene?.parcels).toHaveLength(39)
})

it('reads a scene.json with fields of the wrong type as if they were not there, and keeps the rest', () => {
  const parse = (value: unknown) => parseSceneJson(new TextEncoder().encode(JSON.stringify(value))) ?? {}
  const odd = parse({
    display: { title: { a: 1 }, description: 7, navmapThumbnail: [], favicon: 'icon.png' }, contact: 'me', worldConfiguration: { name: {}, places: { optOut: true } },
    scene: { parcels: [5, '0,0', null], base: 9 }, spawnPoints: [null, { name: 3, position: null, cameraTarget: null }], main: 'bin/index.js'
  })
  expect(odd).toEqual({
    display: { favicon: 'icon.png' }, worldConfiguration: { places: { optOut: true } }, scene: { parcels: ['0,0'] }, spawnPoints: [{}], main: 'bin/index.js'
  })
  expect(extractSettings(odd)).toMatchObject({ title: '', description: '', thumbnailPath: null, parcels: ['0,0'], base: '' })
  expect(spawnWorldPosition(odd)).toBe('8,0,8')
  expect(parse({ display: null, scene: [], spawnPoints: {} })).toEqual({})
})
