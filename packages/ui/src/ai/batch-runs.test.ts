import { describe, expect, it, vi } from 'vitest'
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

  it('never runs two builds for the same entity at once, whatever the case of its name', () => {
    expect(ownRun([model('Stove'), model('stove '), model('Bin')], 0)).toBe(1)
  })

  it('leaves a build under a parent, and every other request, to run in order', () => {
    expect(ownRun([{ type: 'placeModel', id: 'tree' }, model('Bin')], 0)).toBe(0)
    expect(ownRun([{ ...model('Lid'), parent: 'Bin' }], 0)).toBe(0)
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
