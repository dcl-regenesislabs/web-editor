import { expect, it } from 'vitest'
import { TITLE_CHECK_ID } from './scene-check-title'
import { check, context } from './scene-check-fixtures'

const built = { '512': { Transform: { position: { x: 8, y: 0, z: 8 } } } }
const run = check(TITLE_CHECK_ID)

it('warns of a scene with content still under the new-scene name, and says the creator renames it', () => {
  const found = run(context({ snapshot: built, title: 'My Scene' }))
  expect(found).toHaveLength(1)
  expect(found[0]).toMatchObject({ id: TITLE_CHECK_ID, level: 'warning', title: 'The scene is still called "My Scene"' })
  expect(found[0].detail).toContain('Rename the scene from its card\'s menu on the home page.')
  expect(found[0].detail).toContain('The assistant cannot change the title: it tells the creator instead.')
  expect(run(context({ snapshot: built, title: '  ' })).map((f) => f.title)).toEqual(['The scene has no name'])
})

it('leaves alone a named scene, an empty one and one whose scene.json was not read', () => {
  expect(run(context({ snapshot: built, title: 'Rooftop Rush' }))).toEqual([])
  expect(run(context({ snapshot: { '0': {} }, title: 'My Scene' }))).toEqual([])
  expect(run(context({ snapshot: built }))).toEqual([])
})
