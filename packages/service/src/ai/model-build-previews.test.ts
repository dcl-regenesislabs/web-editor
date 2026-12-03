import { expect, it } from 'vitest'
import { createModelBuilds } from './model-builds.ts'
import type { EditorToolContent } from '../../../contract/src/editor-tools.ts'

const usage = { cost: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }

async function built(previews: unknown[]) {
  const builds = createModelBuilds({
    write: async () => ({ text: 'root.clear()', usage }),
    call: async () => JSON.stringify({ stats: { triangles: 100, materials: 1 }, preview: previews.shift() })
  })
  await builds.tool.execute('fixture', { style: 'Steel', models: previews.map((_, index) => ({
    into: `Prop ${index + 1}`, brief: 'A functional prop', triangles: 1000
  })) }, undefined, undefined, {} as never)
  await builds.settled()
  return builds
}

const preview = (image: string) => ({ mimeType: 'image/jpeg', image, width: 768, height: 256 })

it('delivers labelled rendered previews from parallel builds once, without serializing image bytes into text', async () => {
  const builds = await built([preview('first-image'), preview('second-image')])
  const report = builds.takeReport()
  expect(report?.content.filter(part => part.type === 'image')).toEqual([
    { type: 'image', mimeType: 'image/jpeg', data: 'first-image' },
    { type: 'image', mimeType: 'image/jpeg', data: 'second-image' }
  ])
  const text = report?.content.filter(part => part.type === 'text').map(part => part.text).join('\n')
  expect(text).toContain('Prop 1')
  expect(text).toContain('Prop 2')
  expect(text).toMatch(/studio/i)
  expect(text).not.toContain('first-image')
  expect(builds.takeReport()).toBeNull()
})

it('shares the image-count and payload budgets with the browser response carrying the report', async () => {
  const builds = await built([preview('a'.repeat(150_000)), preview('b'.repeat(150_000)), preview('c')])
  const existing: EditorToolContent[] = [{ type: 'image', mimeType: 'image/jpeg', data: 'x'.repeat(200_000) }]
  const report = builds.takeReport(existing)
  expect(report?.content.filter(part => part.type === 'image').map(part => part.data)).toEqual(['a'.repeat(150_000), 'c'])
  expect(report?.text).toContain('Preview omitted')
  expect(report?.text).toContain('Prop 2')

  const crowded = await built([preview('new')])
  expect(crowded.takeReport(Array.from({ length: 4 }, () => existing[0]))?.content.some(part => part.type === 'image')).toBe(false)
})

it('omits malformed or oversized previews without losing the successful model report', async () => {
  const builds = await built([preview('x'.repeat(400_001)), { ...preview('bad'), width: 0 }, preview('good')])
  const report = builds.takeReport()
  expect(report?.content.filter(part => part.type === 'image').map(part => part.data)).toEqual(['good'])
  expect(report?.text).toContain('Prop 1')
  expect(report?.text).toContain('Prop 2')
  expect(report?.text).toContain('built')
  expect(report?.text).not.toContain('bad')
})
