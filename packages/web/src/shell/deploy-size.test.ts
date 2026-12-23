import { expect, it } from 'vitest'
import { publishedSize } from './deploy-size'

it('counts a file once per path but its bytes once per content, as publishing does', async () => {
  const same = new Uint8Array([1, 2, 3, 4])
  const files = new Map([['a.png', same], ['copy/a.png', new Uint8Array(same)], ['scene.json', new Uint8Array([9])]])
  const size = await publishedSize(files)
  expect(size).toMatchObject({ bytes: 5, files: 3, sizes: new Map([['a.png', 4], ['copy/a.png', 4], ['scene.json', 1]]) })
  expect(size.contents.get('a.png')).toBe(size.contents.get('copy/a.png'))
  expect(size.contents.get('scene.json')).not.toBe(size.contents.get('a.png'))
})
