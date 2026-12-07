import { describe, expect, test } from 'vitest'
import { legacySceneLogs, unquoteGuestValues } from './scene-logs'

describe('legacySceneLogs', () => {
  test('an older reply passes through untouched', () => {
    const old = '(+3 older entries not retained)\n[4.30] Log: LOG hello\n[4.31] SceneError: ERROR boom'
    expect(legacySceneLogs(old)).toBe(old)
    expect(legacySceneLogs('(no logs)')).toBe('(no logs)')
  })

  test('a cursor reply drops its header and reads as the older shape', () => {
    const reply = [
      'latestSeq=42 dropped=0 source=scene',
      '41 [5.10] [scene] info LOG "[timeSync] client synced, offset" 2 "ms"',
      '42 [5.30] [scene] error ERROR "boom: something broke"'
    ].join('\n')
    expect(legacySceneLogs(reply)).toBe(
      '[5.10] Log: LOG [timeSync] client synced, offset 2 ms\n[5.30] SceneError: ERROR boom: something broke'
    )
  })

  test('a header with nothing under it is an empty reply', () => {
    expect(legacySceneLogs('latestSeq=0 dropped=0 source=scene')).toBe('')
  })

  test('a JSON payload in a string comes back as JSON', () => {
    const probe = { state: { score: 3, name: 'a "b"' }, now: 1 }
    const quoted = JSON.stringify(`[studio] game-probe 3 ${JSON.stringify(probe)}`)
    const out = legacySceneLogs(`latestSeq=7 dropped=0 source=scene\n7 [1.00] [scene] info LOG ${quoted}`)
    expect(out).toBe(`[1.00] Log: LOG [studio] game-probe 3 ${JSON.stringify(probe)}`)
  })

  test('continuation lines join the line they belong to', () => {
    const reply = [
      'latestSeq=2 dropped=0 source=scene omitted=1',
      '1 [2.00] [scene] error ERROR [Error boom Error: boom',
      '        at tick (main.js:1:1)]',
      '2 [2.10] [scene] info LOG "after"'
    ].join('\n')
    expect(legacySceneLogs(reply).split('\n')).toEqual([
      '[2.00] SceneError: ERROR [Error boom Error: boom',
      '    at tick (main.js:1:1)]',
      '[2.10] Log: LOG after'
    ])
  })

  test("the client's own lines read as the scene's do", () => {
    const reply = 'latestSeq=3 dropped=0 source=scene+client\n3 [0.50] [client:comms] warn w'
    expect(legacySceneLogs(reply)).toBe('[0.50] Log: w')
  })

  test('text from the older browser runtime keeps its quotes', () => {
    // a scene run outside the guest (`sceneJs`) prints strings as they are
    const reply = 'latestSeq=1 dropped=0 source=scene\n1 [1.00] [scene] info LOG she said "hi" twice'
    expect(legacySceneLogs(reply)).toBe('[1.00] Log: LOG she said "hi" twice')
  })
})

describe('unquoteGuestValues', () => {
  test('strings lose their quotes; other values stay as the guest printed them', () => {
    expect(unquoteGuestValues('"a" 2 true null undefined [Function] -1.5e3 NaN')).toBe('a 2 true null undefined [Function] -1.5e3 NaN')
    expect(unquoteGuestValues('"x" Object {a: "b c", d: Array(2) [1, "]"]}')).toBe('x Object {a: "b c", d: Array(2) [1, "]"]}')
    expect(unquoteGuestValues('Array(1) ["}"] "tail"')).toBe('Array(1) ["}"] tail')
    expect(unquoteGuestValues('"line\\nbreak \\u00e9"')).toBe('line\nbreak é')
  })

  test('free text is not a guest rendering', () => {
    expect(unquoteGuestValues('hello world')).toBeNull()
    expect(unquoteGuestValues('"unterminated')).toBeNull()
    expect(unquoteGuestValues('"a""b"')).toBeNull()
  })
})
