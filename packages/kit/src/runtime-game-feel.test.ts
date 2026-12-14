import { describe, expect, it } from 'vitest'
import { DEFAULT_SHOVE_RULES, facing, pickShoveTarget, shoveReady } from '../runtime-modules/pure/shoveRules'
import { BURSTS, MAX_LIVE_BURSTS, burstSeconds, scaledBurst } from '../runtime-modules/pure/juicePresets'
import { mainTouchAction, touchButtonHidden, visibleTouchButtons } from '../runtime-modules/pure/phoneControls'

const at = (x: number, z: number, y = 0) => ({ x, y, z })

describe('shove rules', () => {
  it('hits the nearest player in front within range', () => {
    const target = pickShoveTarget(at(0, 0), { x: 0, z: 1 }, [
      { player: 'far', position: at(0, 2.4) },
      { player: 'near', position: at(0.3, 1) },
      { player: 'behind', position: at(0, -1) }
    ])
    expect(target?.player).toBe('near')
    expect(Math.hypot(target!.push.x, target!.push.z)).toBeCloseTo(1)
  })

  it('misses players beside, behind, too far or on another level', () => {
    const candidates = [
      { player: 'side', position: at(2, 0) },
      { player: 'behind', position: at(0, -1) },
      { player: 'far', position: at(0, 3) },
      { player: 'above', position: at(0, 1, 2) }
    ]
    expect(pickShoveTarget(at(0, 0), { x: 0, z: 1 }, candidates)).toBeNull()
  })

  it('pushes the way the attacker faces when both stand on the same spot', () => {
    const target = pickShoveTarget(at(0, 0), { x: 1, z: 0 }, [{ player: 'same', position: at(0.01, 0) }])
    expect(target?.push).toEqual({ x: 1, z: 0 })
  })

  it('refuses a facing that is not a direction and normalizes one that is', () => {
    expect(facing('a', 1)).toBeNull()
    expect(facing(0, 0)).toBeNull()
    expect(facing(3, 4)).toEqual({ x: 0.6, z: 0.8 })
  })

  it('waits the cooldown between two shoves', () => {
    const ms = DEFAULT_SHOVE_RULES.cooldownSeconds * 1000
    expect(shoveReady(undefined, 0)).toBe(true)
    expect(shoveReady(1000, 1000 + ms - 1)).toBe(false)
    expect(shoveReady(1000, 1000 + ms)).toBe(true)
  })
})

describe('juice presets', () => {
  it('keeps every burst a small one-shot within the phone and Unity budgets', () => {
    for (const preset of Object.values(BURSTS)) {
      expect(preset.count).toBeGreaterThan(0)
      expect(preset.count).toBeLessThanOrEqual(150)
      expect(preset.lifetime).toBeLessThanOrEqual(3)
    }
    // every burst alive at once stays under Unity's 1000 live particles per scene
    const worst = Math.max(...Object.values(BURSTS).map((p) => p.count))
    expect(worst * MAX_LIVE_BURSTS).toBeLessThanOrEqual(1000)
  })

  it('scales a burst within bounds and keeps it alive past its particles', () => {
    expect(scaledBurst(BURSTS.hit, 10).count).toBe(BURSTS.hit.count * 3)
    expect(scaledBurst(BURSTS.hit, Number.NaN).count).toBe(BURSTS.hit.count)
    expect(scaledBurst(BURSTS.hit, 0).count).toBe(Math.round(BURSTS.hit.count * 0.25))
    expect(burstSeconds(BURSTS.confetti)).toBeGreaterThan(BURSTS.confetti.lifetime)
  })
})

describe('touch buttons', () => {
  const base = { hideAll: false, declared: true, used: false, jumpDisabled: false }

  it('keeps jump on a phone while the player can jump, whatever the scene declared', () => {
    expect(touchButtonHidden('jump', base)).toBe(false)
    expect(touchButtonHidden('jump', { ...base, jumpDisabled: true })).toBe(true)
  })

  it('hides undeclared actions only when the scene declared some', () => {
    expect(touchButtonHidden('action', base)).toBe(true)
    expect(touchButtonHidden('action', { ...base, used: true })).toBe(false)
    expect(touchButtonHidden('action', { ...base, declared: false })).toBe(false)
  })

  it('hides everything while a window is open', () => {
    expect(touchButtonHidden('jump', { ...base, hideAll: true })).toBe(true)
    expect(touchButtonHidden('action', { ...base, used: true, hideAll: true })).toBe(true)
  })

  it('keeps the scene verb in the large button now that jump stays on screen', () => {
    const order = ['pointer', 'E', 'F', 'jump', '1']
    expect(mainTouchAction(order, new Set(['F', 'E']), undefined, 'jump')).toBe('E')
    expect(mainTouchAction(order, new Set(['jump', '1']), undefined, 'jump')).toBe('1')
    expect(mainTouchAction(order, new Set(['E', 'F']), 'F', 'jump')).toBe('F')
    expect(mainTouchAction(order, new Set(['jump']), undefined, 'jump')).toBe('jump')
    expect(mainTouchAction(order, new Set<string>(), undefined, 'jump')).toBeUndefined()
  })

  it('counts jump among the buttons a phone shows while it stays on screen', () => {
    expect(visibleTouchButtons({ declared: 1, declaresJump: false, jumpDisabled: false, total: 8 })).toBe(2)
    expect(visibleTouchButtons({ declared: 1, declaresJump: false, jumpDisabled: true, total: 8 })).toBe(1)
    expect(visibleTouchButtons({ declared: 2, declaresJump: true, jumpDisabled: false, total: 8 })).toBe(2)
    expect(visibleTouchButtons({ declared: 2, declaresJump: true, jumpDisabled: true, total: 8 })).toBe(1)
    expect(visibleTouchButtons({ declared: 0, declaresJump: false, jumpDisabled: false, total: 8 })).toBe(8)
  })
})
