import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FAST_SWINGS, SOURCE_GLB, emoteSeconds, fasterEmote, readGlbChunks } from './generate-fast-swings.mjs'

describe('the faster mining swings', () => {
  const source = fs.readFileSync(SOURCE_GLB)

  it('are committed as the generator makes them', () => {
    for (const { speed, file } of FAST_SWINGS) expect(Buffer.compare(fs.readFileSync(file), fasterEmote(source, speed))).toBe(0)
  })

  // the explorer plays a file as an emote by its ending, and the swing is the same motion, only quicker
  it('are emotes of the same swing, the speed times shorter', () => {
    const base = emoteSeconds(source)
    const { json: original } = readGlbChunks(source)
    for (const { speed, file } of FAST_SWINGS) {
      expect(file.endsWith('_emote.glb')).toBe(true)
      const bytes = fs.readFileSync(file)
      expect(emoteSeconds(bytes)).toBeCloseTo(base / speed, 4)
      const { json } = readGlbChunks(bytes)
      expect(json.animations.map((a) => a.channels.length)).toEqual(original.animations.map((a) => a.channels.length))
      expect(json.nodes.map((n) => n.name)).toEqual(original.nodes.map((n) => n.name))
    }
  })
})
