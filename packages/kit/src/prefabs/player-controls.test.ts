import { expect, it, vi } from 'vitest'
import type { PBInputModifier } from '@dcl/sdk/ecs'
import { createPressReader, lockTravel } from '../../runtime-modules/playerControls'

const host = vi.hoisted(() => ({ current: null as PBInputModifier | null, command: null as { timestamp: number } | null }))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => false }))
vi.mock('@dcl/sdk/ecs', () => ({
  engine: { PlayerEntity: 1 },
  inputSystem: { getInputCommand: () => host.command },
  PointerEventType: { PET_DOWN: 1 },
  InputModifier: {
    getOrNull: () => host.current,
    createOrReplace: (_player: number, value: PBInputModifier) => { host.current = value },
    deleteFrom: () => { host.current = null }
  }
}))

it('reads a press once per button and controller without suppressing the next press', () => {
  const pilot = createPressReader()
  const hud = createPressReader()
  expect(pilot(1)).toBe(false)
  host.command = { timestamp: 20 }
  expect(pilot(1)).toBe(true)
  expect(hud(1)).toBe(true)
  expect(pilot(2)).toBe(true)
  host.command = { timestamp: 20 }
  expect(pilot(1)).toBe(false)
  host.command = { timestamp: 21 }
  expect(pilot(1)).toBe(true)
})

it.each([true, false])('keeps overlapping stuns and pickups independent, pickup first %s', first => {
  const before: PBInputModifier = { mode: { $case: 'standard', standard: { disableGliding: true } } }
  host.current = before
  const pickup = lockTravel({ disableJump: true })
  const stun = lockTravel()
  const locked = { disableWalk: true, disableJog: true, disableRun: true, disableGliding: true }
  expect(host.current?.mode?.standard).toEqual({ ...locked, disableJump: true })
  const [release, remaining] = first ? [pickup, stun] : [stun, pickup]
  release()
  release()
  expect(host.current?.mode?.standard).toEqual(first ? locked : { ...locked, disableJump: true })
  remaining()
  expect(host.current).toEqual(before)
})

it('respects another controller replacing the modifier, even when a new hold starts', () => {
  host.current = null
  lockTravel()()
  expect(host.current).toBeNull()
  const old = lockTravel()
  const replacement: PBInputModifier = { mode: { $case: 'standard', standard: { disableEmote: true } } }
  host.current = replacement
  const next = lockTravel()
  old()
  expect(host.current?.mode?.standard?.disableJog).toBe(true)
  next()
  expect(host.current).toEqual(replacement)
})
