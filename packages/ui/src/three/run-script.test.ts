import { expect, it } from 'vitest'
import * as T from 'three'
import { craft } from './craft'
import { runScript } from './run-script'

function run(code: string) {
  const root = new T.Group()
  let restarts = 0
  runScript(code, { craft }, root, [], () => restarts++)
  return { restarts, heights: root.children.map((n) => n.position.y) }
}

it('builds a script that forgot to unpack part of the toolkit, without keeping its first attempt', () => {
  const forgot = "const box = 2; root.add(new THREE.Group()); oval(root, '#ffffff', [0, box, 0], 1)"
  expect(run(forgot)).toEqual({ restarts: 1, heights: [0, 2] })
  const unpacked = "const { oval } = addons.craft(root, clips); oval(root, '#ffffff', [0, 2, 0], 1)"
  expect(run(unpacked)).toEqual({ restarts: 0, heights: [2] })
  expect(() => run("nothing(root)")).toThrow('nothing is not defined')
})

it('recognizes a missing toolkit name in the words Safari uses', () => {
  const safari = "if (typeof oval === 'undefined') throw new ReferenceError(\"Can't find variable: oval\"); oval(root, '#ffffff', [0, 2, 0], 1)"
  expect(run(safari)).toEqual({ restarts: 1, heights: [2] })
})
