import { expect, it, vi } from 'vitest'
import { terrainScript } from '../actions/terrain-ground'
import { dataLayerListFiles, dataLayerReadFileBytes } from '../engine/datalayer'
import { buildDistrict, districtParts } from './district'

vi.mock('../engine/datalayer', () => ({ dataLayerListFiles: vi.fn(), dataLayerReadFileBytes: vi.fn() }))

function fixture() {
  vi.mocked(dataLayerListFiles).mockResolvedValue([])
  vi.mocked(dataLayerReadFileBytes).mockResolvedValue(new TextEncoder().encode(terrainScript('meadow', [64, 64], 12)))
  return {
    terrain: { src: 'models/terrain-f2bddd39.glb' },
    occupied: () => false,
    editing: vi.fn(() => true),
    weather: vi.fn(async () => ({
      id: '124',
      script: 'src/scripts/DistrictWeather.ts',
      texture: 'assets/weather/rain.png'
    })),
    settings: vi.fn(async () => ({})),
    light: vi.fn(async () => ({})),
    build: vi.fn(async (r: Record<string, unknown>) => ({ id: '123', model: r.name ?? r.into }))
  }
}
const custom = { ground: '#7a4a6e', path: '#b8b2a8', sky: { zenith: '#101828', horizon: '#c05020', hour: 20, ambient: '#8090c0', brightness: 0.6 } }
const signal = new AbortController().signal
it('exports separate, reproducible scripts and uses the matching arrival only after placement', async () => {
  const host = fixture()
  const input = { seed: 151, weather: 'rain', custom }
  const result = await buildDistrict(input, host, signal)
  const { parts } = districtParts(input)
  expect(result.spawnApplied).toBe(true)
  expect(host.build.mock.calls.map((c) => c[0].code)).toEqual(parts.map((p) => p.code))
  expect(host.build).toHaveBeenCalledOnce()
  expect(host.light).toHaveBeenCalledWith(expect.objectContaining({ hour: 20, ambient: '#8090c0', brightness: 0.6 }))
  expect(host.weather).toHaveBeenCalledWith(expect.objectContaining({ texture: 'assets/weather/rain.png' }))
  expect(result.layers.at(-1)).toMatchObject({ name: 'District weather', script: 'src/scripts/DistrictWeather.ts' })
  expect(host.settings).toHaveBeenCalledWith({ spawnPoints: [result.spawn] })
  expect(result.landmark[0]).toEqual(result.spawn.cameraTarget.x)
})
it('preserves light and spawn retries when Play takes over after terrain builds', async () => {
  const host = fixture()
  const editing = vi.fn(async () => false).mockResolvedValueOnce(true)
  const result = await buildDistrict({ custom, weather: 'clear' }, { ...host, editing }, signal)
  expect(host.build).toHaveBeenCalledOnce()
  expect(host.light).not.toHaveBeenCalled()
  expect(host.settings).not.toHaveBeenCalled()
  expect(result).toMatchObject({ spawnApplied: false, retry: [{ type: 'sceneLight' }, { type: 'sceneSettings' }] })
})

it('preserves edited landscapes and existing project sources', async () => {
  const host = fixture()
  vi.mocked(dataLayerReadFileBytes).mockResolvedValueOnce(new TextEncoder().encode('custom'))
  await expect(buildDistrict({ setting: 'landscape' }, host, signal)).rejects.toThrow(/untouched/)
  vi.mocked(dataLayerListFiles).mockResolvedValueOnce(['models/src/district-streets.js'])
  await expect(buildDistrict({ setting: 'landscape' }, host, signal)).rejects.toThrow(/already exists/)
  expect(host.build).not.toHaveBeenCalled()
  expect(host.settings).not.toHaveBeenCalled()
})
it('reports partial placement without changing spawn when the land fails', async () => {
  const host = fixture()
  host.build.mockRejectedValueOnce(Error('save failed'))
  const result = await buildDistrict({ setting: 'landscape' }, host, signal)
  expect(host.build).toHaveBeenCalledTimes(1)
  expect(result).toMatchObject({ failed: 'Terrain', pending: ['Terrain', 'District streets'], spawnApplied: false })
  expect(host.settings).not.toHaveBeenCalled()
})

it('stops placing layers once Play starts, so none of them is left runtime-only', async () => {
  const host = fixture()
  host.editing.mockReturnValueOnce(true).mockReturnValue(false)
  const result = await buildDistrict({ setting: 'landscape', weather: 'rain' }, host, signal)
  expect(host.build).toHaveBeenCalledTimes(1)
  expect(result).toMatchObject({ failed: 'District weather', error: expect.stringContaining('Play started'), spawnApplied: false })
  expect(result.pending).toEqual(['District streets', 'District weather'])
  expect(host.weather).not.toHaveBeenCalled()
  expect(host.settings).not.toHaveBeenCalled()
})

it('hands back the spawn write when Play starts after the last layer', async () => {
  const host = fixture()
  const input = { seed: 151, setting: 'landscape', weather: 'clear' }
  const layers = districtParts(input).parts.length
  for (let i = 0; i < layers; i++) host.editing.mockReturnValueOnce(true)
  host.editing.mockReturnValue(false)
  const result = await buildDistrict(input, host, signal)
  expect(result).toMatchObject({ spawnApplied: false, retry: [{ type: 'sceneSettings', spawnPoints: [result.spawn] }] })
  expect(result.error).toContain('spawn')
  expect(host.settings).not.toHaveBeenCalled()
})

it('keeps what it built when the scene refuses the spawn, as with a district wider than the land', async () => {
  const host = fixture()
  host.settings.mockRejectedValueOnce(Error('Spawn point "Arrival" stands on parcel 4,1'))
  const result = await buildDistrict({ custom, width: 128, weather: 'clear' }, host, signal)
  expect(result.layers).toHaveLength(host.build.mock.calls.length)
  expect(result).toMatchObject({ spawnApplied: false, retry: [{ type: 'sceneSettings', spawnPoints: [result.spawn] }] })
  expect(result.error).toContain('The spawn was not set.')
  expect(result.error).toContain('stands on parcel 4,1')
})

it('preserves the weather and spawn when only the decorative street layer fails', async () => {
  const host = fixture()
  host.build.mockResolvedValueOnce({ id: '122', model: 'Terrain' }).mockRejectedValueOnce(Error('mesh failed'))
  const result = await buildDistrict({ setting: 'landscape', weather: 'snow' }, host, signal)
  expect(result).toMatchObject({ failed: 'District streets', pending: ['District streets'], spawnApplied: true })
  expect(host.weather).toHaveBeenCalledOnce()
  expect(host.settings).toHaveBeenCalledWith({ spawnPoints: [result.spawn] })
})

it('skips precipitation on clear days and never exports a weather GLB', async () => {
  const host = fixture()
  const result = await buildDistrict({ setting: 'landscape', weather: 'clear' }, host, signal)
  expect(result.spawnApplied).toBe(true)
  expect(host.weather).not.toHaveBeenCalled()
  expect(host.build.mock.calls.some(([r]) => r.name === 'District weather')).toBe(false)
})

it('sets the arrival light once and adds a client script only for a change in the air', async () => {
  const host = fixture()
  const atmosphere = { ambient: '#ef9123', mist: 0.1 }
  const areas = [
    { name: 'Town', x: 32, z: 8, radius: 5, height: 0, atmosphere },
    { name: 'Wood', x: 32, z: 48, radius: 5, height: 0, atmosphere: { ...atmosphere, ground: '#497552' } }
  ]
  const input = { setting: 'landscape', custom, map: { areas } }
  await buildDistrict(input, host, signal)
  expect(host.light).toHaveBeenCalledWith(expect.objectContaining({
    hour: 20, ambient: atmosphere.ambient, brightness: 0.6, sky: expect.objectContaining({ mist: 0.1 })
  }))
  expect(host.weather).not.toHaveBeenCalled()
  areas[1].atmosphere.mist = 0.7
  await buildDistrict(input, host, signal)
  expect(host.weather).toHaveBeenCalledWith(expect.objectContaining({ source: expect.stringContaining('applyLight(at)') }))
  expect(host.weather.mock.calls[0]).not.toContainEqual(expect.objectContaining({ texture: expect.anything() }))
})

it.each(['src/scripts/DistrictWeather.ts', 'assets/weather/rain.png', 'models/src/district-weather.js'])(
  'protects %s before changing terrain',
  async (path) => {
    const host = fixture()
    vi.mocked(dataLayerListFiles).mockResolvedValueOnce([path])
    await expect(buildDistrict({ setting: 'landscape', weather: 'rain' }, host, signal)).rejects.toThrow(/Weather already exists/)
    expect(host.build).not.toHaveBeenCalled()
  }
)
it('applies the planned spawn and landscape even when snowfall needs reattaching', async () => {
  const host = fixture()
  host.weather.mockImplementationOnce(async () => {
    host.occupied = () => true
    vi.mocked(dataLayerListFiles).mockResolvedValue(['assets/weather/snow.png', 'src/scripts/DistrictWeather.ts'])
    throw Error('attachment failed')
  })
  const map = { areas: [{ name: 'Lift', x: 16, z: 12, radius: 6, height: 2 }], spawn: [16, 9], face: [17, 12] }
  const result = await buildDistrict({ setting: 'landscape', weather: 'snow', custom, map }, host, signal)
  expect(result).toMatchObject({
    failed: 'District weather',
    pending: ['District weather'],
    spawnApplied: true,
    retry: [{ type: 'attachScript', to: 'District weather', script: 'src/scripts/DistrictWeather.ts' }]
  })
  expect(host.settings).toHaveBeenCalledWith({ spawnPoints: [result.spawn], landscapeTerrain: false })
})

it('keeps both retries if Play interrupts the weather attachment', async () => {
  const host = fixture()
  host.weather.mockImplementationOnce(async () => {
    host.editing.mockReturnValue(false)
    host.occupied = () => true
    vi.mocked(dataLayerListFiles).mockResolvedValue(['assets/weather/rain.png', 'src/scripts/DistrictWeather.ts'])
    throw Error('paused')
  })
  const result = await buildDistrict({ custom, weather: 'rain' }, host, signal)
  expect(host.settings).not.toHaveBeenCalled()
  expect(result).toMatchObject({
    spawnApplied: false,
    retry: [{ type: 'attachScript' }, { type: 'sceneSettings', spawnPoints: [result.spawn] }]
  })
})

it.each(['landscape', 'village', 'city'])('frames a nearby subject beside the player for %s', (setting) => {
  for (const radius of [4, 7, 9]) {
    const result = districtParts({ approach: 'near', setting, radius, rise: 3 })
    const { position, cameraTarget } = result.spawn
    const [x, y, z] = result.landmark
    const distance = Math.hypot(x - position.x, z - position.z)
    expect(position.y).toBe(y)
    expect(distance).toBeLessThan(radius)
    expect(distance).toBeLessThan(5)
    expect(distance).toBeGreaterThan(2.5)
    expect(cameraTarget.x).toBeGreaterThan(x + 1)
    expect(cameraTarget.z).toBe(z)
  }
})

it('gives the writer the level entrance in world and local coordinates on new vistas only', () => {
  const result = districtParts({ layout: 'switchback', setting: 'landscape', radius: 8 })
  const [x, y, z] = result.landmark
  expect(result.entry).toEqual({ x, y, z: z - 8 })
  expect(result.entryLocal).toEqual([0, 0, -8])
  expect(result.parts.every(part => part.code.includes('"alignedEntry":true'))).toBe(true)
  expect(districtParts({ approach: 'near' }).entry).toBeUndefined()
})
it('builds only the land of a custom world and hands back its free spots', async () => {
  const host = fixture()
  host.build.mockResolvedValue({ id: '512', model: 'Terrain', notes: ['{"trees":[[1,0,2],[3,0,4]]}', '{"trees":[[5,1,6]]}', 'cut {"tre'] } as never)
  const result = await buildDistrict({ seed: 7, custom }, host, signal)
  expect(host.build.mock.calls.map(([r]) => r.into ?? r.name)).toEqual(['Terrain'])
  expect(result).toMatchObject({ spawnApplied: true, trees: [[1, 0, 2], [3, 0, 4], [5, 1, 6]] })
  expect(result).toMatchObject({ sites: { trees: 3, cover: 1, lots: expect.any(Number) } })
  expect(host.settings).toHaveBeenCalledWith({ spawnPoints: [result.spawn] })
})
it('keeps the free spots of a custom world, and what to send again, when its light and weather fail', async () => {
  const host = fixture()
  host.build.mockResolvedValue({ id: '512', model: 'Terrain', notes: ['{"trees":[[1,0,2]]}'] } as never)
  host.light.mockRejectedValueOnce(Error('a Sky prefab lights this scene'))
  host.weather.mockRejectedValueOnce(Error('attachment failed'))
  const result = await buildDistrict({ seed: 7, weather: 'rain', custom }, host, signal)
  expect(result.layers.map((l) => l.name)).toEqual(['Terrain'])
  expect(result).toMatchObject({
    spawnApplied: true, trees: [[1, 0, 2]], sites: { trees: 1 }, pending: ['Scene light', 'District weather'],
    retry: [{ type: 'sceneLight', hour: 20, ambient: '#8090c0', brightness: 0.6, sky: { horizon: '#c05020' } }]
  })
  const broken = fixture()
  broken.build.mockRejectedValueOnce(Error('save failed'))
  expect(await buildDistrict({ seed: 7, custom }, broken, signal)).not.toHaveProperty('sites')
})
it.each(['village', 'city'])('asks for a design before building any %s', async (setting) => {
  const host = fixture()
  await expect(buildDistrict({ setting, theme: 'spooky' }, host, signal)).rejects.toThrow('custom:{ground,path,sky')
  expect(host.build).not.toHaveBeenCalled()
})
it('retries sky and lighting together when Play starts after the land is built', async () => {
  const host = fixture()
  host.editing.mockReturnValueOnce(true).mockReturnValue(false)
  const result = await buildDistrict({ seed: 7, custom }, host, signal)
  expect(result).toMatchObject({ retry: [{ type: 'sceneLight', sky: { zenith: '#101828' } }, { type: 'sceneSettings' }] })
})
it('asks only for the kinds of piece an invented wilderness has room for', async () => {
  const host = fixture()
  host.build.mockResolvedValue({ id: '512', model: 'Terrain', notes: ['{"trees":[[1,0,2]]}'] } as never)
  const result = await buildDistrict({ seed: 7, setting: 'landscape', custom }, host, signal)
  expect(result).toMatchObject({ sites: { lots: 0 }, next: expect.stringContaining('trees') })
  expect(result).toMatchObject({ next: expect.not.stringContaining('lots') })
  expect(result).toMatchObject({ next: expect.stringContaining('at:' + JSON.stringify(result.landmark)) })
})

it('builds one terrain and applies the game sky and fog through scene lighting', async () => {
  const host = fixture()
  const areas = [{ name: 'Wick', x: 16, z: 12, radius: 6, height: 2 }]
  const map = { areas, spawn: [16, 9], face: [17, 12] }
  const result = await buildDistrict({ width: 32, depth: 24, setting: 'landscape', custom, map, weather: 'leaves' }, host, signal)
  expect(result.route).toEqual(areas)
  expect(result.art.map?.paths).toEqual([])
  expect(host.build.mock.calls.map(([r]) => r)).toMatchObject([
    { into: 'Terrain', collisions: 'model', code: expect.stringContaining('"name":"Wick"') }
  ])
  expect(host.light).toHaveBeenCalledWith({
    hour: 20, ambient: '#8090c0', brightness: 0.6,
    sky: { zenith: '#101828', horizon: '#c05020', mist: 0.3, stars: 0 }
  })
  expect(host.weather).toHaveBeenCalledOnce()
  expect(host.settings).toHaveBeenCalledWith({ landscapeTerrain: false, spawnPoints: [expect.objectContaining({
    position: { x: 16, y: 2, z: 9 }, cameraTarget: { x: 17, y: 3.25, z: 12 }
  })] })
  const open = fixture()
  await buildDistrict({ width: 32, depth: 24, setting: 'landscape', custom, map: { ...map, edge: 'open' } }, open, signal)
  expect(open.settings).toHaveBeenCalledWith({ spawnPoints: [result.spawn] })
})

it('rejects a malformed map before replacing the starter ground', async () => {
  const host = fixture()
  const areas = [{ name: 'Camp', x: 8, z: 10, radius: 5, height: 1 }, { name: 'Hideout', x: 28, z: 10, radius: 5, height: 2 }]
  for (const patch of [
    { spawn: [25, 10] }, { paths: [{ from: 'Camp', to: 'Missing' }] },
    { paths: [{ from: 'Camp', to: 'Hideout', bend: 3 }] }, { areas: [areas[0], { ...areas[1], height: 6 }] }
  ]) {
    await expect(buildDistrict({ setting: 'landscape', custom, map: { areas, ...patch } }, host, signal)).rejects.toThrow()
  }
  expect(host.build).not.toHaveBeenCalled()
})
