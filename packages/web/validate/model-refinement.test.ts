import { expect, it, vi } from 'vitest'
import { createFileTools, sameBytes } from '../../ui/src/ai/file-tools.ts'
import { createModelBuilds } from '../../service/src/ai/model-builds.ts'
import type { ModelWriter } from '../../service/src/ai/model-builds.ts'
import type { BrowserCall } from '../../service/src/ai/types.ts'

const script = 'models/src/kettle.js'
const original = 'const body = makeBody(); const spout = makeStraightSpout(); root.add(body, spout);'
const revised = original.replace('makeStraightSpout', 'makeCurvedSpout')
const usage = { cost: 0, input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }
const spec = { into: 'Kettle Visual', script, brief: 'Curve the pouring spout; preserve the body and handle.', triangles: 16000, collisions: 'none' }

function fixture(write: ModelWriter, failFirstBuild = false) {
  const files = new Map<string, Uint8Array>([[script, new TextEncoder().encode(original)]])
  const fileTools = createFileTools({
    paths: async () => [...files.keys()], read: async path => files.get(path),
    write: async (path, bytes, expected) => {
      if (!sameBytes(files.get(path), expected)) throw new Error('The file changed during refinement')
      files.set(path, bytes)
    }
  })
  let exports = 0
  const call = vi.fn<BrowserCall>(async (name, args, signal) => {
    if (name === 'read_file' || name === 'write_file') return fileTools(name, args, signal ?? new AbortController().signal)
    if (name !== 'scene_request') throw new Error('Unexpected tool')
    exports++
    if (failFirstBuild && exports === 1) throw new Error('The spout has invalid geometry')
    return JSON.stringify({ id: '512', script, stats: { triangles: 14000, materials: 3 }, clips: [], kb: 100 })
  })
  return { files, call, builds: createModelBuilds({ write, call }) }
}

async function start(builds: ReturnType<typeof createModelBuilds>, models: unknown[] = [spec]) {
  await builds.tool.execute('refine', { style: 'Cream enamel and steel', models }, undefined, undefined, {} as never)
  await builds.settled()
}

it('gives the worker the saved source and rebuilds the same target from its guarded update', async () => {
  const write = vi.fn<ModelWriter>(async turns => {
    expect(turns.map(turn => turn.text).join('\n')).toContain(original)
    expect(turns[0].text).toContain(spec.brief)
    return { text: revised, usage }
  })
  const { files, call, builds } = fixture(write)
  await start(builds)
  expect(new TextDecoder().decode(files.get(script))).toBe(revised)
  expect(call.mock.calls.map(([name]) => name)).toEqual(['read_file', 'write_file', 'scene_request'])
  expect(call.mock.calls[2][1]).toMatchObject({ request: { type: 'buildModel', into: spec.into, script, collisions: 'none' } })
  expect(call.mock.calls[2][1].request).not.toHaveProperty('code')
  expect(builds.takeReport()?.text).toContain(`source: ${script}`)
  expect(write).toHaveBeenCalledTimes(1)
})

it('keeps a concurrent creator edit and stops without exporting or commissioning another rewrite', async () => {
  const write = vi.fn<ModelWriter>(async () => {
    files.set(script, new TextEncoder().encode('const creatorEdit = true;'))
    return { text: revised, usage }
  })
  const { files, call, builds } = fixture(write)
  await start(builds)
  expect(new TextDecoder().decode(files.get(script))).toBe('const creatorEdit = true;')
  expect(call.mock.calls.map(([name]) => name)).toEqual(['read_file', 'write_file'])
  expect(builds.takeReport()?.text).toContain('refinement could not save its source')
  expect(write).toHaveBeenCalledTimes(1)
})

it('uses the new source revision when repairing an export failure', async () => {
  const corrected = revised + '\nfixSpoutNormals();'
  const write = vi.fn<ModelWriter>().mockResolvedValueOnce({ text: revised, usage }).mockResolvedValueOnce({ text: corrected, usage })
  const { files, call, builds } = fixture(write, true)
  await start(builds)
  expect(new TextDecoder().decode(files.get(script))).toBe(corrected)
  const saves = call.mock.calls.filter(([name]) => name === 'write_file').map(([, args]) => args.revision)
  expect(saves).toHaveLength(2)
  expect(saves[0]).not.toBe(saves[1])
  expect(write.mock.calls[1][0].at(-1)?.text).toContain('invalid geometry')
  expect(builds.takeReport()?.text).toContain('built (14000 triangles')
})

it('rejects invalid or duplicated source paths and does not invent a missing source', async () => {
  const write = vi.fn<ModelWriter>(async () => ({ text: revised, usage }))
  const { files, call, builds } = fixture(write)
  for (const path of ['src/index.ts', 'models/src/../kettle.js']) {
    await expect(start(builds, [{ ...spec, script: path }])).rejects.toThrow('saved models/src/<name>.js')
  }
  await expect(start(builds, [spec, { ...spec, into: 'Another Kettle' }])).rejects.toThrow('same saved script')
  expect(call).not.toHaveBeenCalled()
  files.delete(script)
  await start(builds)
  expect(write).not.toHaveBeenCalled()
  expect(builds.takeReport()?.text).toContain('saved script is missing or unreadable')
})
