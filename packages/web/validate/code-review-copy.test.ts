import { describe, expect, it } from 'vitest'
import { createFileTools, sameBytes, type FileToolName, type ProjectFiles } from '../../ui/src/ai/file-tools.ts'
import { createMirror, type Mirror } from '../../service/src/ai/code-review.ts'

function page(initial: Record<string, string> = {}) {
  const encoder = new TextEncoder()
  const store = new Map<string, Uint8Array>(Object.entries(initial).map(([path, content]) => [path, encoder.encode(content)]))
  const project: ProjectFiles = {
    paths: async () => [...store.keys()],
    read: async (path) => store.get(path),
    write: async (path, bytes, expected) => {
      if (!sameBytes(store.get(path), expected)) throw new Error('The file changed.')
      store.set(path, bytes)
    }
  }
  const tools = createFileTools(project)
  const mirror = createMirror()
  // what observedCall hands the mirror: the page's answer, or the failure
  const call = async (tool: FileToolName, args: Record<string, unknown>): Promise<string> => {
    try {
      const answer = await tools(tool, args, new AbortController().signal)
      mirror.saw(tool, args, answer)
      return answer
    } catch (error) {
      mirror.saw(tool, args, '', error instanceof Error ? error.message : String(error))
      return 'failed'
    }
  }
  return { call, mirror, text: (path: string) => new TextDecoder().decode(store.get(path)) }
}

const files = (mirror: Mirror) => mirror.snapshot().files

describe('the service\'s copy of the game', () => {
  it('ends with the text the page holds after writes, single and all edits, failed edits and partial reads', async () => {
    const { call, mirror, text } = page()
    const written = ['let score = 0\ntick()\ntick()\nconst label = "x"\n', 'score = 10', 'tick(dt)', '"$& and $\'"']
    mirror.begin()
    await call('write_file', { path: 'src/scripts/Game.ts', content: written[0], revision: null })
    await call('edit_file', { path: 'src/scripts/Game.ts', old: 'score = 0', new: written[1] })
    await call('edit_file', { path: 'src/scripts/Game.ts', old: 'tick()', new: written[2], all: true })
    await call('edit_file', { path: 'src/scripts/Game.ts', old: '"x"', new: written[3] })
    expect(await call('edit_file', { path: 'src/scripts/Game.ts', old: 'not in the file', new: 'y' })).toBe('failed')
    await call('read_file', { path: 'src/scripts/Game.ts', offset: 2, limit: 1 })
    expect(files(mirror)).toEqual([{ path: 'src/scripts/Game.ts', text: text('src/scripts/Game.ts') }])
    expect(text('src/scripts/Game.ts')).toBe('let score = 10\ntick(dt)\ntick(dt)\nconst label = "$& and $\'"\n')
    expect(mirror.written()).toBe(written.join('').length)
  })

  it('drops a file it cannot follow until the assistant reads it whole', async () => {
    const { call, mirror, text } = page({ 'src/scripts/Old.ts': 'const speed = 1\n' })
    await call('edit_file', { path: 'src/scripts/Old.ts', old: 'speed = 1', new: 'speed = 2' })
    expect(files(mirror)).toEqual([])
    expect(mirror.snapshot().missing).toEqual([expect.stringContaining('src/scripts/Old.ts')])
    await call('read_file', { path: 'src/scripts/Old.ts', query: 'speed' })
    expect(files(mirror)).toEqual([])
    await call('read_file', { path: 'src/scripts/Old.ts' })
    expect(files(mirror)).toEqual([{ path: 'src/scripts/Old.ts', text: text('src/scripts/Old.ts') }])
    expect(mirror.snapshot().missing).toEqual([])
  })

  it('keeps prefab guides apart, and puts the notes on modules the game imports first', async () => {
    const { call, mirror } = page({
      'custom/work_station/ai.md': '# Work Station\nAn occupied station refuses a second item.',
      'src/scripts/runtime/game.ts': 'export const game = {}\n',
      'src/scripts/runtime/zoneBus.ts': 'export function onZone() {}\n'
    })
    await call('read_file', { path: 'custom/work_station/ai.md' })
    await call('read_file', { path: 'src/scripts/runtime/game.ts' })
    await call('search_files', { query: 'export', match: 'zoneBus' })
    await call('write_file', { path: 'src/scripts/Kitchen.ts', content: "import { game } from './runtime/game'\n", revision: null })
    const snapshot = mirror.snapshot()
    expect(snapshot.guides).toEqual([{ path: 'custom/work_station/ai.md', text: '# Work Station\nAn occupied station refuses a second item.' }])
    expect(snapshot.notes).toHaveLength(2)
    expect(snapshot.notes[0]).toContain('runtime/game.ts')
    expect(snapshot.notes[1]).toContain('runtime/zoneBus.ts')
  })
})
