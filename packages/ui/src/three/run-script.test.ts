import { expect, it } from 'vitest'
import * as T from 'three'
import { runScript } from './run-script'

function run(code: string) {
  const root = new T.Group()
  runScript(code, {}, root, [])
  return root.children.map((n) => n.position.y)
}

it('keeps the silhouette of repeated curved parts without rebuilding every detail at close-up resolution', () => {
  const root = new T.Group()
  runScript("for (let i=0;i<100;i++) oval(root, '#226644', [i,0,0], [.12,.04,.3])", {}, root, [], 'repeated')
  const bounds = new T.Box3().setFromObject(root, true)
  expect(bounds.max.x).toBeCloseTo(99.12)
  expect(bounds.min.z).toBeCloseTo(-0.3)
  let triangles = 0
  root.traverse(node => {
    if (node instanceof T.Mesh) triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3
  })
  expect(triangles).toBeLessThanOrEqual(8000)
})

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

it('keeps the full wire mesh in high detail with both ways of calling craft', () => {
  const code = "const args = [root, '#fff', [[0,0,0],[0,1,0]], 0.1]; wire(...args); addons.craft(root, clips).wire(...args)"
  const root = new T.Group()
  runScript(code, {}, root, [])
  runScript(code, {}, root, [], 'high')
  const [standard, explicit, high, full] = root.children.map(node => (node as T.Mesh).geometry.index!.count)
  expect(standard).toBe(explicit)
  expect(high).toBe(full)
  expect(high).toBeGreaterThan(standard)
})
