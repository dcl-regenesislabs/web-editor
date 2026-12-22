import { expect, it } from 'vitest'
import * as T from 'three'
import { craft } from './craft'
import { runScript } from './run-script'

function run(code: string) {
  const root = new T.Group()
  runScript(code, { craft }, root, [])
  return root.children.map((n) => n.position.y)
}

it('makes helpers available while keeping local names and explicit toolkit imports', () => {
  const forgot = "const box = 2; root.add(new THREE.Group()); oval(root, '#ffffff', [0, box, 0], 1)"
  expect(run(forgot)).toEqual([0, 2])
  const unpacked = "const { oval } = addons.craft(root, clips); oval(root, '#ffffff', [0, 2, 0], 1)"
  expect(run(unpacked)).toEqual([2])
  expect(() => run("nothing(root)")).toThrow('nothing is not defined')
})

it('executes model transforms and notes once when a script uses an implicit helper', () => {
  const root = new T.Group()
  let notes = 0
  runScript("root.position.y += 1; addons.note(); oval(root, '#ffffff', [0, 0, 0], 1)", { note: () => notes++ }, root, [])
  expect(root.position.y).toBe(1)
  expect(notes).toBe(1)
})
