import { expect, it } from 'vitest'
import { applyAssistantSettings, compositeFixes } from './scene-json'

const raw = { display: { title: 'Tower' }, scene: { parcels: ['0,0'], base: '0,0' }, main: 'bin/index.js' }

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

it('includes just the cells touched by the half-open footprint, including fractional boundaries', () => {
  expect(applyAssistantSettings(raw, { fitArea: { width: 16, depth: 16 } })).toBe(raw)
  expect(applyAssistantSettings(raw, { fitArea: { width: 0.5, depth: 16, x: 15.75 } }).scene?.parcels).toEqual(['0,0', '1,0'])
  expect(applyAssistantSettings(raw, { fitArea: { width: 480, depth: 48 } }).scene?.parcels).toHaveLength(90)
  expect(applyAssistantSettings(raw, {
    fitArea: { width: 4, depth: 4 }, permissions: ['USE_FETCH']
  }).requiredPermissions).toEqual(['USE_FETCH'])
})

it('fits a full terrain tile over the starting meadow without dropping a parcel', () => {
  const start = { scene: { base: '2,-1', parcels: ['2,-1', '3,-1'] } }
  const expanded = applyAssistantSettings(start, { fitArea: { width: 512, depth: 512 } })
  expect(expanded.scene?.parcels).toHaveLength(1024)
  expect(expanded.scene?.parcels).toContain('33,30')
  expect(applyAssistantSettings(expanded, { fitArea: { width: 160, depth: 320 } })).toBe(expanded)
  expect(start.scene.parcels).toHaveLength(2)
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
  expect(() => applyAssistantSettings(raw, { fitArea: { ...area, width: 1e14 } })).toThrow('1024')
  expect(() => applyAssistantSettings(raw, { fitArea: { width: 512, depth: 512, x: 16 } })).toThrow('existing layout')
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
