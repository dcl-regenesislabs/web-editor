import { posix } from 'node:path'

// Only reviewed entry points and references are discoverable, including through direct reads.
const guides = {
  'add-3d-models': ['Place, size and animate scene models. Use findModels and placeModel for catalog assets or buildModel for custom geometry.', /^(RULE: (Account for model depth|Scale interiors|Single-sided|Parenting)|Loading a 3D Model)/],
  'add-interactivity': ['Pointer events, object interactions, triggers, raycasts and input.', /^(Pointer Events|Proximity Events|Trigger Areas|Raycasting|Global Input|Toggle Pattern)/],
  'advanced-input': ['Custom controls, mobile input, pointer lock, movement restrictions and platform detection.', /^(?!References|Example scenes)/],
  'advanced-rendering': ['Materials, textures, visibility, node overrides, billboards and decorative signs. Use native pointer feedback for actions.'],
  'animations-tweens': ['GLB clips, transitions, tween sequences and animation completion.'],
  'audio-analysis': ['Audio-reactive effects and sample data.'],
  'audio-video': ['AudioSource, streams, video and media events. Use findSounds and addSound for scene audio.', /^(AudioSource|AudioStream|Audio Events|VideoPlayer|Audio-reactive|Permission|Video Limits)/],
  'authoritative-server': ['Server-owned state, validation and timing. Use the installed game runtime.', /^(Server\/Client|Synced Components|Messages|Server Reading|Performance Best|Server Lifecycle)/],
  'camera-control': ['Player camera, fixed and cinematic framing, collision and camera handback.'],
  'fonts': ['Font properties, glyph support and legibility for existing assets.', /^(3D text|UI text|Glyphs|Which clients|Mobile app)/],
  'lighting-environment': ['LightSource, shadows, glow and day cycles. Use the Sky prefab for the environment.', /^(RULE: 3D model|Point Lights|Spot Lights|Shadows|Toggling|Light Limits|Glow|RULE: Photosensitivity)/],
  'multiplayer-sync': ['Shared and per-player state, schema types, synchronization and late arrivals.', /^(?!Multiplayer Testing|Example scenes|REST API|WebSocket)/],
  'npcs': ['AvatarShape characters, interaction and behavior selection. Use game-systems for pooled actors.', /^(Approach 2|Adding interactivity)/],
  'optimize-scene': ['Measure and improve rendering, entity reuse, textures and loading.', /^(Entity Count|Repeated Models|Triangle Count|Texture Optimization|Back-Face|System Optimization|Asset Preloading|Loading Time|Common Performance)/],
  'particle-system': ['ParticleSystem emission, bursts, weather, smoke, sparks and trails.', /^(?!Creator Hub|Resources|Example scenes)/],
  'player-avatar': ['Player state, attachment points, movement, emotes and modifiers. Use search_animations and import_animation for scene clips.', /^(?!Profile Data for Off|Dress the Player|Example scenes)/],
  'player-physics': ['Impulses, launch pads, wind zones, gliding and movement differences across devices.'],
  'scene-runtime': ['Scene lifecycle, timers, systems and engine information.', /^(Async Tasks|Runtime globals|Scene & Realm|World Time|EngineInfo|System Execution|Restricted Actions|Timers|Component|Entity Removal|Logging)/],
  'script-components': ['Attach a script class under src/scripts/ to an entity. Use scene_request to configure entities.', /^(Script structure|When scripts run|Constructor parameters|Referencing assets|Referencing child)/]
}

const references = {
  'add-3d-models': ['model-catalog'],
  'add-interactivity': ['input-reference', 'interactivity-patterns'],
  'advanced-input': ['input-patterns', 'touch-screen-controls'],
  'advanced-rendering': ['rendering-patterns'],
  'animations-tweens': ['animation-patterns'],
  'audio-analysis': ['audio-analysis-example'],
  'audio-video': ['media-reference', 'ambience-design'],
  'build-ui': ['ui-components'],
  'camera-control': ['camera-patterns'],
  'dcl-gdd': ['challenge-experiments', 'core-loop-and-ftue', 'social-design'],
  'dcl-prototype': ['level-design-playbook'],
  'multiplayer-sync': ['networking-patterns'],
  'npcs': ['behavior-selection', 'avatar-shape-npcs'],
  'optimize-scene': ['asset-preloading'],
  'particle-system': ['particle-presets'],
  'player-avatar': ['avatar-apis', 'modifier-areas'],
  'player-physics': ['physics-patterns'],
  'script-components': ['script-params'],
  'sdk-scenes': ['components-reference']
}

const sections = {
  'dcl-gdd/core-loop-and-ftue': /^§[23]/,
  'dcl-gdd/social-design': /^(The loop|Solo means|Quiet hours|Player counts)/,
  'dcl-prototype/level-design-playbook': /^(Where|What)/,
  'npcs/behavior-selection': /^(Choose by|Give each|Cooperating|Check the choice)/
}

function select(text, include) {
  const selected = text.split(/(?=^## )/m).filter(section => section.startsWith('## ') && include.test(section.slice(3)))
  if (!selected.length) throw new Error('Upstream headings changed. Review browser selection.')
  return selected.join('').trim()
}

export async function browserSkills(read) {
  const files = {}
  const catalog = []
  for (const [name, [description, include = /^(?!Example scenes|Resources|Cross-References)/]] of Object.entries(guides)) {
    const path = name + '/SKILL.md'
    const body = select(await read(path), include)
    files[path] = '# ' + name + '\n\n' + description + '\n\n' + body
    catalog.push({ name, description })
  }
  for (const [name, names] of Object.entries(references)) {
    for (const ref of names) {
      const path = name + '/references/' + ref + '.md'
      const text = await read(path)
      const include = sections[name + '/' + ref]
      files[path] = include ? select(text, include) : text
    }
  }
  return { files, catalog }
}

const desktopStep = /\b(?:MCP|npm (?:install|update|run)|npx|curl|grep|get_player_state|attach_script|search_catalog|Blender|desktop Explorer|node_modules|htn-npcs|npc-navigation)\b|--lsd-raw-gltf|\*\*(?:Scene open|Creator Hub|In a Creator Hub|If the scene uses the Creator Hub)|^Editable UI|^\*\*Need a clip|^\*\*Before authoring a custom clip/i

const editorTopics = {
  'coded-ui.md': 'scene-ui/SKILL.md',
  'movement-and-recovery.md': 'game-feel/movement.md',
  'sound-recipes.md': 'game-sounds/SKILL.md',
  'model-patterns.md': 'model-building/SKILL.md'
}

function localLinks(line, path, files) {
  const skill = path.split('/')[0]
  return line.replace(/(?:\[([^\]]+)\]\((?!https?:)([\w.{}\/-]+\.mdc?)(?:#[^)]*)?\)|`((?:\{baseDir\}\/|references\/|\.\.\/)?[\w.\/-]+\.mdc?)`)/g,
    (_, label, link, literal) => {
      const target = (link ?? literal).replace('{baseDir}', skill)
      const options = [target, posix.join(skill, target), posix.join(posix.dirname(path), target)]
      const found = options.find(name => Object.hasOwn(files, posix.normalize(name)))
      const base = posix.basename(target)
      const aliases = Object.keys(files).filter(name => name.endsWith('/references/' + base))
      const replacement = aliases.length === 1 ? aliases[0] : editorTopics[base]
      if (found || replacement) return '`' + posix.normalize(found ?? replacement) + '`'
      const title = base.replace(/\.mdc?$/, '').replaceAll('-', ' ')
      return label ?? title + ' (external reference unavailable)'
    })
}

export function adapt(files) {
  for (const [path, body] of Object.entries(files)) {
    if (path.endsWith('/model-catalog.md')) {
      const rows = body.split('\n').filter(line => line.startsWith('## ') || (!line.startsWith('#') && line.includes(' | ')))
      files[path] = ['Search by keyword with read_skill. Resolve a result with findModels before placeModel.',
        ...rows.map(row => row.split(' | `curl')[0])].join('\n')
      continue
    }
    const source = body.split('### Asset folder conventions')[0]
      .replace(/\n## Creator Hub\n[^]*?(?=\n## |$)/g, '')
      .replace(/For HTN implementation[^]*?references\/composition\.md`\./g, '')
    const kept = []
    let inCode = false
    for (const line of source.split('\n')) {
      if (line.startsWith('```')) inCode = !inCode
      if (inCode || line.startsWith('```')) {
        kept.push(line.replaceAll('assets/scripts/', 'src/scripts/'))
      } else if (!desktopStep.test(line)) {
        kept.push(localLinks(line, path, files).replaceAll('**build-ui**', '**scene-ui**'))
      }
    }
    if (inCode) throw new Error('Incomplete code example in ' + path)
    files[path] = kept.join('\n').replace(/\n{3,}/g, '\n\n').trim()
  }
}
