import { describe, expect, it } from 'vitest'
import type { ModelBox } from '../../scene-budget'
import { HELD_CHECK_ID, heldModels, heldProblem } from './scene-check-held'
import { check, context, entityScripts, scriptRow, transform } from './scene-check-fixtures'

const NAME = 'core-schema::Name'
const NODE = 'custom/resource_node/scripts/resource-node.ts'
const PICKUP = 'custom/pickup_item/scripts/pickup-item.ts'
const run = check(HELD_CHECK_ID)

const centred: ModelBox = { min: [-0.1, -0.08, -0.09], max: [0.1, 0.08, 0.09] }
// the model builder's way: standing on its origin
const grounded: ModelBox = { min: [-0.1, 0, -0.1], max: [0.1, 0.4, 0.1] }
const crate: ModelBox = { min: [-0.5, -0.5, -0.5], max: [0.5, 0.5, 0.5] }

function node(name: string, heldModel: string, kind = 'Wood') {
  return {
    [NAME]: { value: name },
    Transform: transform(),
    ...entityScripts([scriptRow(NODE, { kind: { type: 'string', value: kind }, heldModel: { type: 'string', value: heldModel } })])
  }
}

function look(name: string, src: string, scale = { x: 1, y: 1, z: 1 }, heldScale?: number) {
  const params: Record<string, { type: string; value: unknown }> = { kind: { type: 'string', value: 'Plank' }, supply: { type: 'string', value: 'look only' } }
  if (heldScale !== undefined) params.heldScale = { type: 'number', value: heldScale }
  return {
    [NAME]: { value: name },
    Transform: { ...transform(), scale },
    GltfContainer: { src },
    ...entityScripts([scriptRow(PICKUP, params)])
  }
}

describe('a held model that does not sit in the hand', () => {
  it('resolves a node\'s heldModel in its prefab folder or as a project path', () => {
    const snapshot = { '512': node('Oak Tree', 'models/log.glb'), '513': node('Pine', 'assets/models/log.glb') }
    expect(heldModels(snapshot).map((h) => h.src)).toEqual(['custom/resource_node/models/log.glb', 'assets/models/log.glb'])
  })

  it('passes a model centred on its origin and a hand in size', () => {
    const snapshot = { '512': node('Oak Tree', 'assets/models/log.glb') }
    expect(run(context({ snapshot, heldModelBoxes: { 'assets/models/log.glb': centred } }))).toEqual([])
  })

  it('warns of a model standing on its origin, which hangs below the hand', () => {
    const snapshot = { '512': node('Oak Tree', 'assets/models/log.glb') }
    const found = run(context({ snapshot, heldModelBoxes: { 'assets/models/log.glb': grounded } }))
    expect(found).toHaveLength(1)
    expect(found[0]).toMatchObject({ id: HELD_CHECK_ID, level: 'warning', title: 'A carried "Wood" does not sit in the hand', entityId: '512' })
    expect(found[0].detail).toContain('its centre is 0.2 m from its origin')
    expect(found[0].detail).toContain('Build it centred on its origin')
  })

  it('measures a look at its own scale times heldScale', () => {
    const at = (scale: { x: number; y: number; z: number }, heldScale?: number) =>
      run(context({ snapshot: { '512': look('Plank Look', 'assets/models/crate.glb', scale, heldScale) }, heldModelBoxes: { 'assets/models/crate.glb': crate } }))
    expect(at({ x: 1, y: 1, z: 1 })[0].detail).toContain('it is 1 m across, too big for a hand')
    expect(at({ x: 0.5, y: 0.5, z: 0.5 })).toEqual([])
    expect(at({ x: 1, y: 1, z: 1 }, 0.25)).toEqual([])
  })

  it('says nothing of a model it could not read, or when nothing was measured', () => {
    const snapshot = { '512': node('Oak Tree', 'assets/models/log.glb') }
    expect(run(context({ snapshot, heldModelBoxes: { 'assets/models/log.glb': null } }))).toEqual([])
    expect(run(context({ snapshot }))).toEqual([])
  })

  it('leaves a node on its default lump and a Pickup Item that is not a look alone', () => {
    const plain = { [NAME]: { value: 'Box' }, Transform: transform(), GltfContainer: { src: 'assets/models/crate.glb' }, ...entityScripts([scriptRow(PICKUP, { supply: { type: 'string', value: 'one item' } })]) }
    expect(heldModels({ '512': node('Rock', ''), '513': plain })).toEqual([])
  })

  it('warns when the supply fixture would be carried, then accepts an explicit look for its kind', () => {
    const supply = {
      ...look('Stack', 'stack.glb'),
      ...entityScripts([scriptRow(PICKUP, { kind: { type: 'string', value: 'plank' }, supply: { type: 'string', value: 'endless' } })])
    }
    const heldModelBoxes = { 'stack.glb': crate, 'board.glb': centred }
    const findings = run(context({ snapshot: { '512': supply }, heldModelBoxes }))
    expect(findings[0]?.detail).toContain('look only')
    const snapshot = { '512': supply, '513': look('Loose board', 'board.glb') }
    expect(heldModels(snapshot).map(entry => entry.src)).toEqual(['board.glb'])
    expect(run(context({ snapshot, heldModelBoxes }))).toEqual([])
  })

  it('takes a model off centre sideways too', () => {
    expect(heldProblem({ min: [0.1, -0.05, -0.05], max: [0.3, 0.05, 0.05] }, [1, 1, 1])?.offCentre).toBeCloseTo(0.2)
  })
})
