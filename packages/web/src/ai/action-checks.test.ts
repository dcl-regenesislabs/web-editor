import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { actionChecks } from './action-checks'

function scene(...scripts: Array<Record<string, unknown>>) {
  const data = Object.fromEntries(scripts.map(({ kind = 'task-point', ...values }, i) => {
    const params = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, { value }]))
    const row = { path: 'custom/part/scripts/' + kind + '.ts', layout: JSON.stringify({ params }) }
    return [512 + i, { json: { value: [row] } }]
  }))
  const doc = { components: [{ name: 'asset-packs::Script', data }] }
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
