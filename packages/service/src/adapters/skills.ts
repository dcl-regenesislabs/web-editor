import { readFile, readdir } from 'node:fs/promises'
import { posix } from 'node:path'
import { object } from '../../../contract/src/assistant.ts'

const PAGE_SIZE = 16_000
const SKILLS_DIR = new URL('../../skills/', import.meta.url)
// SDK skills an editor skill replaces: their SKILL.md leaves the catalog, their
// references stay readable because the editor skill links to them.
const SUPERSEDED = new Set(['build-ui'])

export interface SkillsComponent {
  catalog: string
  read(path: string, offset?: number, query?: string, onMiss?: 'page' | 'index'): string
}

// The editor's own skills: every folder next to the bundle that holds a SKILL.md.
async function readEditorSkills(): Promise<{ files: Map<string, string>; catalog: Array<{ name: string; description: string }> }> {
  const files = new Map<string, string>()
  const catalog: Array<{ name: string; description: string }> = []
  async function collect(directory: URL, prefix: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) await collect(new URL(`${entry.name}/`, directory), `${prefix}/${entry.name}`)
      else if (entry.isFile() && entry.name.endsWith('.md')) files.set(`${prefix}/${entry.name}`, await readFile(new URL(entry.name, directory), 'utf8'))
    }
  }
  for (const entry of await readdir(SKILLS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const directory = new URL(`${entry.name}/`, SKILLS_DIR)
    if (!(await readdir(directory)).includes('SKILL.md')) continue
    await collect(directory, entry.name)
    const raw = /^description: (.+)$/m.exec(files.get(`${entry.name}/SKILL.md`) ?? '')?.[1]
    if (raw === undefined) throw new Error(`Missing description: ${entry.name}`)
    catalog.push({ name: entry.name, description: raw.startsWith('"') ? JSON.parse(raw) : raw })
  }
  return { files, catalog }
}

export async function createSkillsComponent(): Promise<SkillsComponent> {
  const bundle: unknown = JSON.parse(await readFile(new URL('sdk-skills.json', SKILLS_DIR), 'utf8'))
  if (!object(bundle) || !object(bundle.files) || !Array.isArray(bundle.catalog)) throw new Error('Invalid SDK skills bundle')
  const files = new Map<string, string>()
  for (const [path, content] of Object.entries(bundle.files)) {
    if (typeof content !== 'string') throw new Error('Invalid SDK skill document')
    files.set(path, content)
  }
  const sdkCatalog = bundle.catalog.map((skill: unknown) => {
    if (!object(skill) || typeof skill.name !== 'string' || typeof skill.description !== 'string' || !files.has(`${skill.name}/SKILL.md`)) {
      throw new Error('Invalid SDK skill catalog')
    }
    return { name: skill.name, description: skill.description }
  })
  const editor = await readEditorSkills()
  for (const name of SUPERSEDED) files.delete(`${name}/SKILL.md`)
  for (const [path, content] of editor.files) files.set(path, content)
  const editorNames = new Set(editor.catalog.map((skill) => skill.name))
  const catalog = [...editor.catalog, ...sdkCatalog.filter((skill) => !SUPERSEDED.has(skill.name) && !editorNames.has(skill.name))]
    .map((skill) => `- ${skill.name}/SKILL.md: ${skill.description}`).join('\n')
  return {
    catalog,
    read(path, offset = 0, query, onMiss = 'page') {
      // Lookups use only this packaged map; model-supplied paths never reach the filesystem.
      if (path.length > 512 || path.startsWith('/') || path.includes('\\') || path.includes('\0')) throw new Error('Unknown SDK skill document')
      const key = posix.normalize(path)
      const source = files.get(key)
      if (source === undefined && key.endsWith('/ai.md'))
        throw new Error('Unknown SDK skill document. For a prefab use read_file with the project guide path returned by placePrefab or import_prefab. Import the prefab first if its copy is missing.')
      if (source === undefined) throw new Error('Unknown SDK skill document')
      if (!Number.isSafeInteger(offset) || offset < 0) throw new Error('Invalid skill offset')
      const baseDir = key.split('/')[0]
      const content = source.replaceAll('{baseDir}', baseDir)
      const page = () => {
        const end = Math.min(offset + PAGE_SIZE, content.length)
        return { path: key, baseDir, offset, content: content.slice(offset, end),
          nextOffset: end < content.length ? end : null,
          ...(key.endsWith('/SKILL.md') ? { references: [...files.keys()].filter((file) => file.startsWith(`${baseDir}/`) && file !== key) } : {}) }
      }
      if (query !== undefined) {
        if (query.trim() === '' || query.length > 128) throw new Error('Invalid skill search')
        const matches: Array<{ offset: number; text: string }> = []
        let cursor = 0
        let total = 0
        for (const line of content.split('\n')) {
          if (cursor >= offset && line.toLowerCase().includes(query.toLowerCase())) {
            total++
            if (matches.length < 20) matches.push({ offset: cursor, text: line.slice(0, 640) })
          }
          cursor += line.length + 1
        }
        if (total === 0 && onMiss === 'index') {
          const sections: Array<{ offset: number; title: string }> = []
          let fenced = false
          let start = 0
          for (const line of content.split('\n')) {
            if (/^ {0,3}(```|~~~)/.test(line)) fenced = !fenced
            if (!fenced && start >= offset && /^#{1,3}\s+/.test(line)) {
              sections.push({ offset: start, title: line.replace(/^#+\s+/, '').trim().slice(0, 72) })
              if (sections.length === 12) break
            }
            start += line.length + 1
          }
          return JSON.stringify({ path: key, matches, total, sections,
            notice: 'No literal matches. Try one shorter term, or omit query and use a section offset to read the page. Offset 0 starts the document.' })
        }
        return JSON.stringify({ path: key, matches, total, ...(total === 0 ? {
          ...page(), notice: 'No literal matches. Read this guide page; query is plain text, not a regular expression.'
        } : {}) })
      }
      return JSON.stringify(page())
    }
  }
}

// Routing cues only. read_skill still serves the complete packaged skill and its references.
const routes = new Map(Object.entries({
  'art-direction': 'Visual style, palette, composition and review.',
  'game-feel': 'Genre, camera, controls, feedback and game testing.',
  'game-sounds': 'Map actions and events to bundled sounds.',
  'game-systems': 'Custom rules, rounds, enemies, health, respawn. Check prefab ownership first.',
  'model-building': 'Create or refine custom geometry with buildModel.',
  'scene-ui': 'React ECS HUD, menus, touch controls, phone layout and checks.',
  'world-building': 'Terrain, areas, scale, walkable routes and landmarks.',
  'add-3d-models': 'Find and place existing GLB or glTF with GltfContainer.',
  'add-interactivity': 'Pointer clicks, hover and event handlers.',
  'advanced-input': 'Input polling, movement controls, language and device.',
  'advanced-rendering': 'Materials, PBR, textures, glow and 3D text.',
  'animations-tweens': 'GLB clips, Animator and transform tweens.',
  'audio-analysis': 'Live amplitude and frequency bands.',
  'audio-video': 'AudioSource, streams and VideoPlayer.',
  'authoritative-server': 'Multiplayer Server setup, authority and deployment.',
  'camera-control': 'Camera state, perspectives and overrides.',
  composites: 'Read the entity and component format.',
  fonts: 'Built-in and custom fonts.',
  'lighting-environment': 'Lights, shadows, sky and environment.',
  'multiplayer-sync': 'Peer-to-peer CRDT, syncEntity and MessageBus.',
  'nft-blockchain': 'NFTs, tokens, wallets and gating.',
  npcs: 'Characters, paths, dialogue and avatar NPCs.',
  'optimize-scene': 'Performance, parcel limits, mobile budgets and draw calls.',
  'particle-system': 'ParticleSystem emitters and effects.',
  'player-avatar': 'Player data, profiles, positions and emotes.',
  'player-physics': 'Forces, impulses, launch and knockback.',
  'scene-runtime': 'Scene lifecycle, async work and SDK services.',
  'script-components': 'Attachable classes, parameters and actions.'
}))

export function skillIndex(catalog: string): string {
  return catalog.split('\n').map(line => {
    const name = /^- ([\w-]+)\/SKILL\.md: /.exec(line)?.[1]
    const cue = name && routes.get(name)
    return cue ? `- ${name}/SKILL.md: ${cue}` : line
  }).join('\n')
}
