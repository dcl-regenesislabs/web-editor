import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { actionChecks } from './action-checks'

function scene(...scripts: Array<Record<string, unknown>>) {
  const data = Object.fromEntries(
    scripts.map(({ kind = 'task-point', ...values }, i) => {
      const params = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value }]))
      const row = { path: 'custom/part/scripts/' + kind + '.ts', layout: JSON.stringify({ params }) }
      return [512 + i, { json: { value: [row] } }]
    })
  )
  const names = Object.fromEntries(scripts.map((spec, i) => [512 + i, { json: { value: spec.name ?? 'Point ' + i } }]))
  const doc = {
    components: [
      { name: 'asset-packs::Script', data },
      { name: 'core-schema::Name', data: names }
    ]
  }
  return new Map<string, Uint8Array>([['assets/scene/main.composite', new TextEncoder().encode(JSON.stringify(doc))]])
}

it('checks each held action against the configured clip, permission and actual tracks', () => {
  const held = { kind: 'work-station', mode: 'hold to work' }
  const files = scene({ ...held, workAnimation: 'chop' }, { ...held, mode: 'timed' })
  const clip = 'custom/part/emotes/Chop_emote.glb'
  expect(actionChecks(files, false)).toMatchObject({ held: 1, issueCount: 2 })
  files.set(clip, new Uint8Array(100))
  expect(actionChecks(files, true)).toMatchObject({ issueCount: 1 })
  files.set(clip, readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  expect(actionChecks(files, true)).toMatchObject({ held: 1, issueCount: 0 })
  const disabled = scene(held)
  disabled.set(clip, files.get(clip)!)
  expect(actionChecks(disabled, true).issues?.[0]).toContain('no station motion')
})

it('finds unseeded cycles, insufficient one-time rewards and mismatched owners regardless of placement order', () => {
  const a = { requires: 'Ink', cost: 2, gives: 'Map' }
  const b = { requires: 'MAP', gives: 'Ink' }
  const seed = { gives: 'ink' }
  const check = (...rows: Array<Record<string, unknown>>) => actionChecks(scene(a, b, ...rows), null).issueCount
  expect(check()).toBe(2)
  expect(check(seed)).toBe(2)
  expect(check(seed, { ...seed, shared: true })).toBe(2)
  expect(check(seed, seed)).toBe(0)
  expect(check({ ...seed, once: false })).toBe(0)
  expect(check({ ...seed, amount: 2 })).toBe(0)
  expect(check({ ...seed, amount: 0 })).toBe(3)
})

it('distinguishes mandatory spending from alternative routes and reusable unlocks', () => {
  const seed = { gives: 'key' }
  const exchange = { requires: 'key', spend: true, gives: 'stamp', once: false }
  const finish = { requires: 'stamp', cost: 2 }
  const check = (...tasks: Record<string, unknown>[]) => actionChecks(scene(...tasks), null)
  expect(check(seed, exchange, finish).issues).toEqual([expect.stringContaining('#514')])
  expect(check(seed, seed, exchange, finish).issueCount).toBe(0)
  expect(check(seed, { ...exchange, spend: false }, finish).issueCount).toBe(0)
  expect(check(seed, exchange, { ...exchange, gives: 'ticket' }).issueCount).toBe(0)
})

it('rejects prerequisites across scopes, loops and rewards from incompatible choices', () => {
  const check = (...points: Record<string, unknown>[]) => actionChecks(scene(...points), null)
  const start = { name: 'Harbour', once: false }
  const left = { name: 'Sail', after: ' harbour ', choice: 'Travel', gives: 'Pass' }
  const right = { name: 'Fly', after: 'Harbour', choice: 'travel', gives: 'Pass' }
  const goal = { name: 'Enter', requires: 'Pass' }
  expect(check(goal, left, right, start).issueCount).toBe(0)
  expect(check(start, left, right, { ...goal, cost: 2 }).issues).toEqual([expect.stringContaining('#515')])
  expect(check(start, left, { ...right, choice: '' }, { ...goal, cost: 2 }).issueCount).toBe(0)
  expect(check(start, { ...left, shared: true }).issues?.[0]).toContain('same scope')
  expect(check({ ...start, after: 'Sail' }, left).issueCount).toBe(2)
  expect(check(start, { ...start, name: ' harbour ' }).issues?.[0]).toContain('duplicate')
})

it('finds a stranded choice even when every point is reachable somewhere', () => {
  const north = { name: 'North', choice: 'direction', gives: 'Key' }
  const south = { name: 'South', choice: 'direction', gives: 'Lens' }
  const exit = { name: 'Escape', requires: 'Key', finish: true }
  const teamWin = { name: 'Team goal', shared: true, finish: true }
  const check = (...rows: Record<string, unknown>[]) => actionChecks(scene(north, south, teamWin, ...rows), null)
  expect(check().issueCount).toBe(0)
  expect(check(exit).issues).toEqual([expect.stringContaining('#513 cannot lead to a finish')])
  expect(check(exit, { name: 'Signal', after: 'South', finish: true }).issueCount).toBe(0)
  expect(check(exit, { name: 'Trade', requires: 'Lens', gives: 'Key' }).issueCount).toBe(0)
})

it('models the first accessible win and starts each new run with empty pockets', () => {
  const finish = { name: 'Summit', finish: true, replayVerb: 'Go again', gives: 'Ice' }
  const detour = { name: 'Cave', afterWin: ' summit ', gives: 'Gem' }
  const check = (...rows: Record<string, unknown>[]) => actionChecks(scene(...rows), null).issues
  expect(check(detour, finish, { requires: 'Gem' })).toEqual([])
  expect(check(detour, finish, { requires: 'Ice' })).toEqual([expect.stringContaining('#514')])
  expect(check(detour, { ...finish, requires: 'Gem' })).toHaveLength(2)
  expect(check(detour, { ...finish, shared: true })).toEqual([expect.stringContaining('same scope')])
  expect(check(detour, { ...finish, replayVerb: '' })).toEqual([expect.stringContaining('replayVerb')])
  expect(check({ ...finish, finish: false })).toEqual([expect.stringContaining('finish enabled')])
  expect(check({ ...finish, afterWin: 'Summit' })).toEqual([expect.stringContaining('earlier win')])
})

it('checks an action against the exact moving clip on its single direct child', () => {
  const files = scene({ successClip: 'Chop_Avatar' })
  const path = 'assets/scene/main.composite'
  const doc = JSON.parse(new TextDecoder().decode(files.get(path)))
  const check = () => {
    files.set(path, new TextEncoder().encode(JSON.stringify(doc)))
    return actionChecks(files, null)
  }
  const data: Record<string, unknown> = { 514: { json: { src: 'models/action.glb' } } }
  doc.components.push({ name: 'core::GltfContainer', data })
  expect(check().issues?.[0]).toContain('direct GLB child')
  doc.components.push({ name: 'core::Transform', data: { 514: { json: { parent: 512 } }, 515: { json: { parent: 512 } } } })
  expect(check().issues?.[0]).toContain('moving clip named Chop_Avatar')
  files.set('models/action.glb', readFileSync(new URL('../../../kit/animations/Chop_emote.glb', import.meta.url)))
  expect(check().issueCount).toBe(0)
  data[515] = data[514]
  expect(check().issues?.[0]).toContain('direct GLB child')
})
