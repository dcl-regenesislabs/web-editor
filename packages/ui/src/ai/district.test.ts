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
    build: vi.fn(async (r: Record<string, unknown>) => ({ id: '123', model: r.name ?? r.into }))
  }
}
const signal = new AbortController().signal
it('exports separate, reproducible scripts and uses the matching arrival only after placement', async () => {
  const host = fixture()
  const input = { seed: 151, weather: 'rain', wall: '#cc9876' }
  const result = await buildDistrict(input, host, signal)
  const { parts } = districtParts(input)
  expect(result.spawnApplied).toBe(true)
  expect(host.build.mock.calls.map((c) => c[0].code)).toEqual(parts.map((p) => p.code))
  expect(parts.every((p) => p.code.includes('#cc9876'))).toBe(true)
  expect(host.build.mock.calls.at(-1)?.[0]).toMatchObject({ collisions: 'none', name: 'District streets' })
  expect(host.weather).toHaveBeenCalledWith(result.art)
  expect(result.layers.at(-1)).toMatchObject({ name: 'District weather', script: 'src/scripts/DistrictWeather.ts' })
  expect(host.settings).toHaveBeenCalledWith({ spawnPoints: [result.spawn] })
  expect(result.landmark[0]).toEqual(result.spawn.cameraTarget.x)
})
it('preserves edited landscapes and existing project sources', async () => {
  const host = fixture()
  vi.mocked(dataLayerReadFileBytes).mockResolvedValueOnce(new TextEncoder().encode('custom'))
  await expect(buildDistrict({}, host, signal)).rejects.toThrow(/untouched/)
  vi.mocked(dataLayerListFiles).mockResolvedValueOnce(['models/src/district-streets.js'])
  await expect(buildDistrict({}, host, signal)).rejects.toThrow(/already exists/)
  expect(host.build).not.toHaveBeenCalled()
  expect(host.settings).not.toHaveBeenCalled()
})
it('reports partial placement without changing spawn when a block fails', async () => {
  const host = fixture()
  host.build.mockResolvedValueOnce({ id: '122', model: 'Terrain' }).mockRejectedValueOnce(Error('save failed'))
  const result = await buildDistrict({}, host, signal)
  expect(result.layers).toHaveLength(1)
  expect(result).toMatchObject({ failed: 'District block 1', spawnApplied: false })
  expect(host.settings).not.toHaveBeenCalled()
})

it('stops placing layers once Play starts, so none of them is left runtime-only', async () => {
  const host = fixture()
  host.editing.mockReturnValueOnce(true).mockReturnValue(false)
  const result = await buildDistrict({ weather: 'rain' }, host, signal)
  expect(host.build).toHaveBeenCalledTimes(1)
  expect(result).toMatchObject({ failed: 'District block 1', error: expect.stringContaining('Play started'), spawnApplied: false })
  expect(result.pending).toContain('District weather')
  expect(host.weather).not.toHaveBeenCalled()
  expect(host.settings).not.toHaveBeenCalled()
})

it('hands back the spawn write when Play starts after the last layer', async () => {
  const host = fixture()
  const input = { seed: 151, weather: 'clear' }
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
  const result = await buildDistrict({ width: 128, weather: 'clear' }, host, signal)
  expect(result.layers).toHaveLength(host.build.mock.calls.length)
  expect(result).toMatchObject({ spawnApplied: false, retry: [{ type: 'sceneSettings', spawnPoints: [result.spawn] }] })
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
  const result = await buildDistrict({ weather: 'clear' }, host, signal)
  expect(result.spawnApplied).toBe(true)
  expect(host.weather).not.toHaveBeenCalled()
  expect(host.build.mock.calls.some(([r]) => r.name === 'District weather')).toBe(false)
})
it.each(['src/scripts/DistrictWeather.ts', 'assets/weather/rain.png', 'models/src/district-weather.js'])(
  'protects %s before changing terrain',
  async (path) => {
    const host = fixture()
    vi.mocked(dataLayerListFiles).mockResolvedValueOnce([path])
    await expect(buildDistrict({ weather: 'rain' }, host, signal)).rejects.toThrow(/Weather already exists/)
    expect(host.build).not.toHaveBeenCalled()
  }
)
it('keeps successful models and reports failed weather attachment', async () => {
  const host = fixture()
  host.weather.mockImplementationOnce(async () => {
    host.occupied = () => true
    vi.mocked(dataLayerListFiles).mockResolvedValue(['assets/weather/snow.png', 'src/scripts/DistrictWeather.ts'])
    throw Error('attachment failed')
  })
  const result = await buildDistrict({ weather: 'snow' }, host, signal)
  expect(result).toMatchObject({
    failed: 'District weather',
    pending: ['District weather'],
    spawnApplied: false,
    retry: [
      { type: 'attachScript', to: 'District weather', script: 'src/scripts/DistrictWeather.ts' },
      { type: 'sceneSettings', spawnPoints: [result.spawn] }
    ]
  })
  expect(host.settings).not.toHaveBeenCalled()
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
