import { it, expect } from 'vitest'
import { districtDirection } from './district.ts'

it('hands only validated art and layout fields from a complete district to model writers', () => {
  const result = { art: { seed: 22, weather: 'rain', trim: '#334455', arbitrary: 'untrusted' }, spawnApplied: true }
  const art = districtDirection(JSON.stringify(result))
  expect(art?.look).toContain('#334455')
  expect(art?.place).toContain('Landmark')
  expect(art?.look).not.toContain('untrusted')
  expect(districtDirection(JSON.stringify({ ...result, spawnApplied: false }))).toBeUndefined()
  expect(districtDirection(JSON.stringify({ ...result, art: { wall: 'invalid' } }))).toBeUndefined()
})

it('shares the entry from the saved plan and ignores unverified coordinates', () => {
  const district = { art: { alignedEntry: true, setting: 'landscape', radius: 8, rise: 2 }, spawnApplied: true }
  const art = districtDirection(JSON.stringify({ ...district, entryLocal: [100, 400, -900] }))
  expect(art?.place).toContain('LOCAL [0,0,-8]')
  expect(art?.place).not.toContain('-900')
  const legacy = districtDirection(JSON.stringify({ ...district, art: { setting: 'landscape' } }))
  expect(legacy?.place).not.toContain('LOCAL')
})
