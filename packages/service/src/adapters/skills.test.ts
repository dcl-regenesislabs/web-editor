import { beforeAll, describe, expect, it } from 'vitest'
import { createSkillsComponent, skillIndex } from './skills.ts'
import type { SkillsComponent } from './skills.ts'

let skills: SkillsComponent
beforeAll(async () => { skills = await createSkillsComponent() })

describe('packaged SDK skills', () => {
  it('advertises SDK guidance and retains references across skills', () => {
    expect(skills.catalog).toContain('script-components/SKILL.md')
    expect(skills.catalog).toContain('add-interactivity/SKILL.md')
    expect(skills.catalog).not.toContain('deploy-scene/SKILL.md')
    expect(skills.catalog).not.toContain('creator-hub-mcp/SKILL.md')
    const skill = JSON.parse(skills.read('add-interactivity/SKILL.md'))
    expect(skill.content).toContain('pointerEventsSystem')
    expect(skill.references).toContain('add-interactivity/references/interactivity-patterns.md')
    const shared = JSON.parse(skills.read('player-avatar/../sdk-scenes/references/components-reference.md'))
    expect(shared.content).toContain('Transform')
  })

  it('layers the editor skills over the SDK skills they replace', () => {
    expect(skills.catalog).toContain('scene-ui/SKILL.md')
    expect(skills.catalog).not.toContain('build-ui/SKILL.md')
    expect(() => skills.read('build-ui/SKILL.md')).toThrow('Unknown SDK skill document')
    const skill = JSON.parse(skills.read('scene-ui/SKILL.md'))
    expect(skill.references).toContain('scene-ui/references/layout-check.md')
    expect(skill.content).toContain('scene-ui/../build-ui/references/ui-components.md')
    expect(JSON.parse(skills.read('scene-ui/../build-ui/references/ui-components.md')).content).toContain('UiEntity')
  })

  it('makes art direction discoverable and keeps its material and lighting references readable', () => {
    expect(skills.catalog).toContain('art-direction/SKILL.md')
    const art = JSON.parse(skills.read('art-direction/SKILL.md'))
    const models = JSON.parse(skills.read('model-building/SKILL.md'))
    const materials = JSON.parse(skills.read('model-building/materials.md'))
    const lighting = JSON.parse(skills.read('art-direction/../game-feel/lighting-review.md'))
    expect(art.nextOffset).toBeNull()
    expect(models.references).toContain('model-building/materials.md')
    expect(materials.nextOffset).toBeNull()
    expect(lighting.nextOffset).toBeNull()
  })

  it('advertises game sounds as a default for every game', () => {
    expect(skills.catalog).toContain('game-sounds/SKILL.md')
    const skill = JSON.parse(skills.read('game-sounds/SKILL.md'))
    expect(skill.content).toContain('addSound')
    expect(skill.content).toContain('AudioSource.playSound')
  })

  it('advertises game feel for every game', () => {
    expect(skills.catalog).toContain('game-feel/SKILL.md')
    const skill = JSON.parse(skills.read('game-feel/SKILL.md'))
    expect(skill.content).toContain('AAPT_RIGHT_HAND')
    expect(skill.content).toContain('In first person, frame the local tool')
    expect(skill.content).toMatch(/registered prefab, the visible client\s+instance/)
    expect(skill.content).toContain('game.state')
  })

  it.each([
    '../.auth.json', '../../.env', '/etc/passwd', 'C:\\secrets', 'constructor', '__proto__',
    'sdk-scenes/SKILL.md', 'deploy-worlds/SKILL.md', 'https://example.com/image.png',
    'src/index.ts', 'add-interactivity/../../.auth.json', 'add-interactivity/SKILL.md\0'
  ])('refuses paths outside the bundled guidance: %s', (path) => {
    expect(() => skills.read(path)).toThrow('Unknown SDK skill document')
  })

  it('paginates long guidance and searches large catalogs without returning the entire file', () => {
    const first = JSON.parse(skills.read('build-ui/references/ui-components.md'))
    expect(first.content.length).toBe(16_000)
    expect(first.nextOffset).toBe(16_000)
    const next = JSON.parse(skills.read('build-ui/references/ui-components.md', first.nextOffset))
    expect(next.offset).toBe(16_000)
    expect(next.content).not.toBe(first.content)
    const search = JSON.parse(skills.read('add-3d-models/references/model-catalog.md', 0, 'tree'))
    expect(search.total).toBeGreaterThan(20)
    expect(search.matches).toHaveLength(20)
    expect(search.matches[0].text.toLowerCase()).toContain('tree')
    expect(JSON.parse(skills.read('add-3d-models/references/model-catalog.md', search.matches[0].offset)).content).toMatch(/^.*tree/i)
    expect(() => skills.read('scene-ui/SKILL.md', -1)).toThrow('Invalid skill offset')
    expect(() => skills.read('scene-ui/SKILL.md', 0, '')).toThrow('Invalid skill search')
  })

  it('returns bounded guidance when a literal search misses instead of leaving modeling rules unread', () => {
    const missed = JSON.parse(skills.read('model-building/SKILL.md', 0, 'material\\(|relief|wood|fabric'))
    expect(missed.total).toBe(0)
    expect(missed.matches).toEqual([])
    expect(missed.content).toContain("addons.material(name)")
    expect(missed.content).toContain('Use `view`')
    expect(missed.content.length).toBeLessThanOrEqual(16_000)
    const long = JSON.parse(skills.read('add-3d-models/references/model-catalog.md', 0, 'not-a-real-model-search'))
    expect(long.content.length).toBe(16_000)
    expect(long.nextOffset).toBe(16_000)
  })
})

it('keeps every skill address and unknown descriptions when using routing cues', () => {
  const extra = '- new-skill/SKILL.md: A future topic'
  const catalog = skills.catalog + '\n' + extra
  const index = skillIndex(catalog)
  const paths = (text: string) => text.split('\n').map(row => row.split(':')[0])
  expect(paths(index)).toEqual(paths(catalog))
  expect(index).toContain(extra)
  expect(index.length).toBeLessThan(catalog.length / 2)
})

it('routes misplaced prefab guides to the project without echoing the supplied path', () => {
  expect(() => skills.read('../custom/private/ai.md')).toThrow(/read_file.*import_prefab/)
  expect(() => skills.read('custom/private/ai.md')).not.toThrow(/private/)
})

it('bounds a miss without changing hits, ordinary reads or access to the rest of the skill', () => {
  const path = 'game-feel/SKILL.md'
  const run = (query?: string, offset = 0) => skills.read(path, offset, query, 'index')
  expect(run()).toBe(skills.read(path))
  expect(run('camera')).toBe(skills.read(path, 0, 'camera'))
  const miss = JSON.parse(run('unmatched-private-query'))
  expect(miss).toMatchObject({ total: 0, matches: [] })
  expect(miss.content).toBeUndefined()
  expect(JSON.stringify(miss)).not.toContain('private-query')
  expect(miss.sections.length).toBeGreaterThan(0)
  expect(miss.sections.length).toBeLessThanOrEqual(12)
  for (const section of miss.sections) {
    expect(JSON.parse(run(undefined, section.offset)).content.split('\n')[0]).toContain(section.title)
  }
  const offset = miss.sections[1].offset
  expect(JSON.parse(run('unmatched-private-query', offset)).sections[0].offset).toBe(offset)
  expect(JSON.parse(run('unmatched-private-query', 100000000)).sections).toEqual([])
})

it('keeps every advertised skill reachable after a miss at a lower total character count', () => {
  let before = 0
  let after = 0
  const paths = skills.catalog.split('\n').map(line => line.slice(2, line.indexOf(':')))
  for (const path of paths) {
    const query = 'test-no-matching-line-617593'
    const page = skills.read(path, 0, query, 'page')
    const hint = skills.read(path, 0, query, 'index')
    const direct = skills.read(path)
    expect(skills.read(path, 0, undefined, 'index')).toBe(direct)
    const term = JSON.parse(direct).content.match(/[a-zA-Z]{4,15}/)[0]
    const hit = skills.read(path, 0, term)
    expect(JSON.parse(hit).total).toBeGreaterThan(0)
    expect(skills.read(path, 0, term, 'index')).toBe(hit)
    const index = JSON.parse(hint)
    expect(index.total).toBe(0)
    for (const section of index.sections) {
      const heading = JSON.parse(skills.read(path, section.offset)).content.split('\n')[0]
      expect(heading).toContain(section.title)
    }
    before += page.length
    after += hint.length
  }
  expect(after).toBeLessThan(before / 5)
})
