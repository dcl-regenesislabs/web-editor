// The Lucky Box's own contract: the two params the request and its guide name,
// the entity shape its script looks for, and the click/cooldown/lid decisions.
import { describe, expect, it } from 'vitest'
import { getScriptParams } from '../script/parser'
import { readPrefabFile as read } from './builtin-fixtures'
import { ASSET_PATH_TOKEN, SCRIPT_COMPONENT, isRecord, parsePrefabComposite, parsePrefabData } from './format'
import {
  CLOSED_BOX,
  MAX_TEXT_CHARS,
  MESSAGE_SECONDS,
  OPEN_DEGREES,
  OPEN_SECONDS,
  findHinge,
  lidDegrees,
  messageLines,
  pickLine,
  press,
  tick,
  type BoxState
} from '../../../desktop/prefabs/lucky-box/scripts/pure/box'

const FOLDER = 'lucky-box'
const LINES = ['one', 'two', 'three']

function run(state: BoxState, seconds: number, dt = 1 / 30): BoxState {
  let next = state
  for (let t = 0; t < seconds - 1e-9; t += dt) next = tick(next, dt)
  return next
}

describe('the lucky box prefab', () => {
  const composite = parsePrefabComposite(read(`${FOLDER}/composite.json`), FOLDER)
  const component = (name: string) => composite.components.find((c) => c.name === name)?.data ?? {}

  it('is single player: no Multiplayer Server SDK, group or permissions', () => {
    const data = parsePrefabData(read(`${FOLDER}/data.json`), FOLDER, 'fallback')
    expect(data.name).toBe('Lucky Box')
    expect(data.requiresSdk).toBeUndefined()
    expect(data.group).toBeUndefined()
    expect(data.requiredPermissions ?? []).toEqual([])
    expect(read(`${FOLDER}/scripts/lucky-box.tsx`)).not.toMatch(/~runtime\/(game|rpc|serverState)|syncEntity/)
  })

  it('runs its script on the root, whose children are the body and the lid hinge the script turns', () => {
    const script = component(SCRIPT_COMPONENT)['512']?.json
    const value = isRecord(script) && Array.isArray(script.value) ? script.value : []
    expect(isRecord(value[0]) ? value[0].path : undefined).toBe(`${ASSET_PATH_TOKEN}/scripts/lucky-box.tsx`)
    const names = component('core-schema::Name')
    const parent = (id: string) => {
      const json = component('core::Transform')[id]?.json
      return isRecord(json) ? json.parent : undefined
    }
    const ids = Object.keys(names)
    const hinges = ids.filter((id) => parent(id) === 512 && ids.some((other) => parent(other) === Number(id)))
    expect(hinges).toEqual(['514'])
    const colliders = Object.keys(component('core::MeshCollider'))
    expect(colliders.map((id) => parent(id)).sort()).toEqual([512, 514])
  })

  it('offers messages (three lines) and cooldown (5 seconds) in the inspector', () => {
    const { params, error } = getScriptParams(read(`${FOLDER}/scripts/lucky-box.tsx`))
    expect(error).toBeUndefined()
    expect(Object.keys(params)).toEqual(['messages', 'cooldown'])
    expect(params.messages.type).toBe('array')
    expect(params.messages.value).toHaveLength(3)
    expect(params.cooldown).toMatchObject({ type: 'number', value: 5 })
  })
})

describe('the lucky box decisions', () => {
  it('shows a random line for 3 seconds and opens the lid', () => {
    const opened = press(CLOSED_BOX, LINES, 5, 0.5)
    expect(opened.text).toBe('two')
    expect(opened.open).toBe(true)
    const animated = run(opened, OPEN_SECONDS)
    expect(lidDegrees(animated.openness)).toBeCloseTo(OPEN_DEGREES)
    expect(run(opened, MESSAGE_SECONDS - 0.1).text).toBe('two')
    expect(run(opened, MESSAGE_SECONDS + 0.1).text).toBe('')
  })

  it('ignores clicks during the cooldown and closes when it ends', () => {
    const opened = press(CLOSED_BOX, LINES, 5, 0)
    const later = run(opened, 4)
    expect(press(later, LINES, 5, 0.99)).toBe(later)
    const closed = run(later, 1 + OPEN_SECONDS + 0.1)
    expect(closed.open).toBe(false)
    expect(closed.openness).toBe(0)
    expect(press(closed, LINES, 5, 0.99).text).toBe('three')
  })

  it('finds the hinge by shape, never by name, and never the body', () => {
    const body = { id: 513, drawn: true, hasChildren: false }
    const hinge = { id: 514, drawn: false, hasChildren: true }
    expect(findHinge([body, hinge])).toBe(514)
    expect(findHinge([{ ...body, hasChildren: true }, hinge])).toBe(514)
    expect(findHinge([body])).toBeNull()
  })

  it('picks every line and only real lines', () => {
    expect([0, 0.34, 0.67, 0.999].map((r) => pickLine(LINES, r))).toEqual(['one', 'two', 'three', 'three'])
    expect(messageLines(['  hi  there ', '', 3, 'x'.repeat(200)])).toEqual(['hi there', `${'x'.repeat(MAX_TEXT_CHARS - 1)}…`])
    expect(press(CLOSED_BOX, [], 5, 0.5)).toMatchObject({ open: true, text: '' })
    const clover = `${'x'.repeat(MAX_TEXT_CHARS - 2)}🍀 and more`
    expect(messageLines([clover])).toEqual([`${'x'.repeat(MAX_TEXT_CHARS - 2)}🍀…`])
  })
})
