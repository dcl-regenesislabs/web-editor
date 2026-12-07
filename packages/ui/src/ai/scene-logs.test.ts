import { describe, expect, it } from 'vitest'
import { makeCommands } from '@scene/commands'
import { parseProbe } from './game-probe'
import { parseGameLife } from '../features/play/game-life'
import { errorLines, lastSeconds } from '../features/editor/log-roles'
import { previewServerLogReader, type DclEditorHost } from '../engine/hosted'

// `/scene_logs` as an engine from dcl-one 0b50b23dc on prints it: a cursor
// header, seq-numbered lines, and every string a scene logs JSON-quoted
const probe = JSON.stringify({ state: { score: 2 }, now: 5, life: 'running', requests: [] })
const reply = [
  'latestSeq=42 dropped=0 source=scene',
  `40 [5.10] [scene] info LOG ${JSON.stringify('[studio] game-life running')}`,
  `41 [5.20] [scene] info LOG ${JSON.stringify(`[studio] game-probe 3 ${probe}`)}`,
  `42 [5.30] [scene] error ERROR ${JSON.stringify('boom: something broke')}`
].join('\n')

describe('scene logs from an engine with the cursor and the wasm guest', () => {
  it('read the same through the editor as the older shape did', async () => {
    const cmd = makeCommands(async (name) => (name === 'scene_logs' ? reply : ''))
    const logs = await cmd.sceneLogs(100)
    expect(parseGameLife(logs)).toBe('running')
    expect(parseProbe(logs, 3)).toEqual({ state: { score: 2 }, omitted: {}, now: 5, life: 'running', requests: [] })
    expect(errorLines(logs)).toEqual(['ERROR boom: something broke'])
    expect(lastSeconds(logs)).toBe(5.3)
  })
})

describe("the host's scene server console from the wasm guest", () => {
  it('reads as the browser runtime printed it', () => {
    const lines = [{ seq: 1, level: 'log' as const, msg: `LOG ${JSON.stringify('[server] [timeSync] ready')} 2` }]
    const read = previewServerLogReader({ version: 1, previewServerLogs: () => lines } as unknown as DclEditorHost)
    expect(read?.(0)).toEqual([{ seq: 1, level: 'log', msg: 'LOG [server] [timeSync] ready 2' }])
    expect(previewServerLogReader({ version: 1 } as unknown as DclEditorHost)).toBeUndefined()
  })
})
