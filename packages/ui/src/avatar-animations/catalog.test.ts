import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { avatarAnimations, type AnimationClip } from '.'
import { searchAnimations } from './search'
import { inspectModel } from '../model-info'

const SHIPPED = fileURLToPath(new URL('../../../kit/animations/', import.meta.url))
const clips = avatarAnimations.filter((entry): entry is AnimationClip => entry.source !== 'built-in')
const top = (query: string, n = 3): string[] => searchAnimations(avatarAnimations, query).slice(0, n).map((entry) => entry.ref)

// What a new entry must satisfy, whoever adds it: search only finds what is described, and an import only
// writes bytes it can verify.
describe('the avatar animation catalog', () => {
  it('gives every entry a unique ref, a name, a description and tags to be found by', () => {
    const refs = avatarAnimations.map((entry) => entry.ref)
    expect(new Set(refs).size).toBe(refs.length)
    for (const entry of avatarAnimations) {
      expect(entry.name.trim(), entry.ref).not.toBe('')
      expect(entry.description.trim().length, entry.ref).toBeGreaterThan(5)
      expect(entry.tags.length, entry.ref).toBeGreaterThan(0)
    }
  })

  it('writes each clip to its own animations/<name>_emote.glb', () => {
    const names = clips.map((clip) => clip.filename.toLowerCase())
    expect(new Set(names).size).toBe(names.length)
    for (const clip of clips) {
      expect(clip.filename, clip.ref).toMatch(/^[A-Za-z0-9_-]+_emote\.glb$/)
      expect(clip.sha256, clip.ref).toMatch(/^[0-9a-f]{64}$/)
      expect(clip.seconds, clip.ref).toBeGreaterThan(0)
    }
  })

  it('ships every editor clip in packages/kit/animations with the bytes the catalog names, and nothing else', () => {
    const editor = clips.filter((clip) => clip.source === 'editor')
    expect(fs.readdirSync(SHIPPED).filter((file) => file.endsWith('.glb')).sort()).toEqual(editor.map((clip) => clip.filename).sort())
    for (const clip of editor) {
      const bytes = fs.readFileSync(`${SHIPPED}${clip.filename}`)
      expect(createHash('sha256').update(bytes).digest('hex'), clip.filename).toBe(clip.sha256)
      const model = inspectModel(new Uint8Array(bytes))
      expect(model.animations.length, clip.filename).toBeGreaterThan(0)
      expect(model.externalResources, clip.filename).toEqual([])
      expect(bytes.length, clip.filename).toBeLessThanOrEqual(5 * 1024 * 1024)
    }
    const folder = editor.reduce((sum, clip) => sum + fs.statSync(`${SHIPPED}${clip.filename}`).size, 0)
    expect(folder, 'every deploy carries the whole folder').toBeLessThanOrEqual(20 * 1024 * 1024)
  })

  it('names built-ins by the explorer id, the only thing triggerEmote takes', () => {
    for (const entry of avatarAnimations) {
      if (entry.source === 'built-in') expect(entry.ref).toBe(`builtin:${entry.id}`)
    }
  })
})

describe('searchAnimations', () => {
  it('finds a game action in the words a game asks for it', () => {
    expect(top('chopping')[0]).toBe('editor:chop')
    expect(top('stir')[0]).toBe('editor:stir')
    expect(top('get hit')[0]).toBe('builtin:getHit')
    expect(top('damage')[0]).toBe('builtin:getHit')
    expect(top('die')[0]).toBe('builtin:knockOut')
    expect(top('sword attack')[0]).toBe('avatar:sword_attack')
    expect(top('celebrate win')).toContain('builtin:fistpump')
    expect(top('swim')).toEqual(expect.arrayContaining(['editor:swim', 'editor:tread_water']))
  })

  it('finds the clips a shooter, a fight and a farm ask for', () => {
    expect(top('hold rifle')[0]).toBe('editor:hold_rifle')
    expect(top('shoot gun')[0]).toBe('editor:bubble_shooter')
    expect(top('sword combo')).toContain('editor:sword_slash_1')
    expect(top('dodge')).toEqual(expect.arrayContaining(['editor:dive_left', 'editor:dive_right']))
    expect(top('carry')).toContain('editor:carry_basket')
    expect(top('victory pose')[0]).toBe('editor:pose_win')
  })

  it('finds the clips a crafting, survival and party game ask for', () => {
    expect(top('hold hammer')).toContain('editor:hammer_idle')
    expect(top('roast campfire')[0]).toBe('avatar:marshmallow_standing')
    expect(top('zombie')[0]).toBe('editor:zombie')
    expect(top('eat cake')[0]).toBe('editor:eat_cake')
    expect(top('power up')[0]).toBe('editor:power_up')
  })

  it('keeps swimming apart from a goalkeeper dive, and mining apart from being hit', () => {
    expect(top('swim', 5)).not.toContain('editor:dive_left')
    expect(top('get hit', 5)).not.toContain('editor:mine')
  })

  it('keeps being hit apart from hitting', () => {
    expect(top('attack', 5)).not.toContain('builtin:getHit')
  })

  it('ranks what answers more of the query first, and still finds part of it', () => {
    expect(top('pick up floor')[0]).toBe('editor:pickup_floor')
    expect(searchAnimations(avatarAnimations, 'shoot throw').length).toBeGreaterThan(0)
  })

  it('ignores the words every clip has, and lists everything without a usable word', () => {
    expect(top('punch animation')[0]).toBe('builtin:punch')
    expect(searchAnimations(avatarAnimations, 'emote')).toHaveLength(avatarAnimations.length)
  })
})
