import { describe, expect, it, vi } from 'vitest'
import { state } from '@scene/state'
import { NAME_COMPONENT } from '@scene/custom-components'
import { ownRun, reserved, reserveTextures } from './batch-runs'

vi.mock('@scene/state', () => ({ state: { snapshot: {} } }))
vi.mock('@scene/allowed-components', () => ({ isAllowedComponent: () => true }))
vi.mock('../engine/cmd', () => ({ cmd: { componentSchema: () => Promise.reject(new Error('no engine')) } }))
vi.mock('../actions/entities', () => ({ uiAddEntities: vi.fn() }))

const model = (into: string) => ({ type: 'buildModel', into, code: 'root.add(new THREE.Mesh())' })

describe('ownRun', () => {
  it('takes a run of builds on different entities, and stops at another kind of request', () => {
    expect(ownRun([model('Stove'), model('Counter'), model('Bin'), { type: 'check' }, model('Late')], 0)).toBe(3)
  })

  it('never runs two builds for the same entity at once, whatever the case of its name, its also targets included', () => {
    expect(ownRun([model('Stove'), model('stove '), model('Bin')], 0)).toBe(1)
    expect(ownRun([{ ...model('Counter 1'), also: ['Counter 2', { into: 'Plate Look', collisions: 'none' }] }, model('plate look')], 0)).toBe(1)
    expect(ownRun([model('Counter 2'), { ...model('Counter 1'), also: ['counter 2'] }, model('Bin')], 0)).toBe(1)
  })

  it('keeps writes to the same model source in request order', () => {
    const first = { ...model('North door'), name: 'Red Gate' }
    const second = { ...model('South door'), name: 'Red-Gate' }
    expect(ownRun([first, second], 0)).toBe(1)
  })

  it('serializes a name and an ID for the same stand-in even with distinct source names', () => {
    const previous = state.snapshot
    state.snapshot = { '512': { [NAME_COMPONENT]: { value: 'North door' } } }
    try {
      expect(ownRun([{ ...model('512'), name: 'First' }, { ...model('North door'), name: 'Second' }], 0)).toBe(1)
    } finally {
      state.snapshot = previous
    }
  })

  it('leaves a build under a parent, and every other request, to run in order', () => {
    expect(ownRun([{ type: 'placeModel', id: 'tree' }, model('Bin')], 0)).toBe(0)
    expect(ownRun([{ ...model('Lid'), parent: 'Bin' }], 0)).toBe(0)
    expect(ownRun([model('Chair'), { type: 'buildModel', into: 'Seat', script: 'models/src/chair.js' }], 0)).toBe(1)
  })

  it('takes a run of icons with different ids, and stops at one it already holds', () => {
    const icon = (id: string) => ({ type: 'addIcon', id, size: 128 })
    expect(ownRun([icon('game-icons:tomato'), icon('game-icons:cabbage'), icon('tabler:star'), icon('game-icons:tomato'), icon('tabler:clock')], 0)).toBe(3)
  })
})

describe('reserveTextures', () => {
  it('counts what running builds will add until each releases, a shared file once per build that uses it', () => {
    const first = reserveTextures(3, ['materials/T_Wood_D.jpg'])
    const second = reserveTextures(1, ['materials/T_Wood_D.jpg'])
    expect(reserved.textures).toBe(4)
    first()
    expect(reserved.textures).toBe(1)
    expect(reserved.shared.has('materials/T_Wood_D.jpg')).toBe(true)
    second()
    expect(reserved).toEqual({ textures: 0, shared: new Map() })
  })
})
