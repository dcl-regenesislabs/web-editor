import { NEAR_SPAWN_ALONE } from './model-targets.ts'
import { phoneLead } from './phone-overlap.ts'
import { createHash } from 'node:crypto'
import { BROWSER_TOOLS, object } from '../../../contract/src/assistant.ts'
import { ASSET_ACTIONS, BACKGROUND_SKIPPED, BACKGROUND_TIMEOUT, MOBILE_VIEW_INTERRUPTED, MOBILE_VIEW_SKIPPED } from '../../../contract/src/editor-tools.ts'
import type { TurnRecord } from './session-log.ts'
import { loadedClean } from './game-review.ts'

type Counts = Record<string, number>
const tools = [...BROWSER_TOOLS, 'plan_game', 'build_models', 'write_modules', 'read_skill', 'make_thumbnail', 'apply_review']
export const sceneOperations = new Set([
  'buildModel', 'placeModel', 'optimizeModel', 'findModels', 'inspect', 'outline', 'check', 'sceneSettings',
  'placePrefab', 'createPrefab', 'setParams', 'attachScript', 'createEntity', 'move', 'setComponent', 'deleteEntity',
  'removeComponent', 'findSounds', 'addSound', 'findIcons', 'addIcon', 'readThumbnail'
])
// Never use creator-provided names, paths, queries or arbitrary SDK keys as dimensions.
const components = ['Transform', 'Animator', 'AudioSource', 'AudioStream', 'AvatarAttach', 'AvatarModifierArea',
  'AvatarShape', 'Billboard', 'CameraModeArea', 'GltfContainer', 'GltfNodeModifiers', 'InputModifier', 'LightSource',
  'MainCamera', 'Material', 'MeshCollider', 'MeshRenderer', 'NftShape', 'PointerEvents', 'SkyboxTime', 'TextShape',
  'TriggerArea', 'Tween', 'TweenSequence', 'VideoPlayer', 'VirtualCamera', 'VisibilityComponent', 'asset-packs::Script']
const guides = ['art-direction', 'code-review', 'game-feel', 'game-sounds', 'game-systems', 'model-building', 'scene-ui',
  'world-building', 'add-3d-models', 'add-interactivity', 'advanced-input', 'advanced-rendering', 'animations-tweens',
  'audio-analysis', 'audio-video', 'authoritative-server', 'build-ui', 'camera-control', 'composites', 'fonts',
  'lighting-environment', 'multiplayer-sync', 'nft-blockchain', 'npcs', 'optimize-scene', 'particle-system',
  'player-avatar', 'player-physics', 'scene-runtime', 'script-components']
const known = (value: unknown, names: readonly string[]) => typeof value === 'string' && names.includes(value) ? value : 'other'
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : []
const text = (value: unknown) => typeof value === 'string' ? value : ''
function json(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) } catch { return undefined }
}

export interface Exposure {
  fingerprint: string
  preambleChars: number
  catalogChars?: number
  toolsChars: number
  schemaChars: Counts
  fixedComponents: Counts
}

export function exposure(preamble: string, definitions: unknown[]): Exposure {
  const catalog = preamble.split('Available SDK skill documents:\n')[1]
  const schemas = definitions.filter(object).map(({ name, description, parameters }) => ({ name, description, parameters }))
  const encoded = JSON.stringify(schemas)
  const fixed = preamble + '\n' + encoded
  return {
    fingerprint: createHash('sha256').update(fixed).digest('hex').slice(0, 16),
    preambleChars: preamble.length, catalogChars: catalog?.length, toolsChars: encoded.length,
    schemaChars: Object.fromEntries(schemas.map(tool => [known(tool.name, tools), JSON.stringify(tool).length])),
    fixedComponents: Object.fromEntries(components.filter(name => fixed.includes(name)).map(name => [name, fixed.split(name).length - 1]))
  }
}

export function experiment(env: NodeJS.ProcessEnv) {
  const label = env.ASSISTANT_EXPERIMENT
  if (label !== undefined && !/^[a-z0-9_-]{1,48}\/[a-z0-9_-]{1,48}$/.test(label))
    throw Error('ASSISTANT_EXPERIMENT must be experiment/variant, lowercase letters, digits, _ or -')
  return {
    label: label ?? 'baseline', version: /^[\w.-]{1,80}$/.test(env.SERVICE_VERSION ?? '') ? env.SERVICE_VERSION : undefined,
    kit: env.DCL_SCENE_KIT === '1', studio: env.DCL_MODEL_STUDIO === '1',
    compactSkills: env.DCL_SCENE_KIT === '1' && env.DCL_COMPACT_SKILLS !== '0',
    skillMissIndex: env.DCL_SCENE_KIT === '1' && env.DCL_SKILL_MISS_INDEX === '1',
    livePickup: env.DCL_SCENE_KIT === '1' && env.DCL_COLLECTION_FIELD !== '0' && env.DCL_LIVE_PICKUP === '1',
    fieldLayout: env.DCL_SCENE_KIT === '1' && env.DCL_COLLECTION_FIELD !== '0' && env.DCL_FIELD_LAYOUT === '1',
    moduleApi: env.DCL_SCENE_KIT === '1' && env.DCL_MODULE_API === '1',
    collectionField: env.DCL_SCENE_KIT === '1' && env.DCL_COLLECTION_FIELD !== '0',
    prefabGrid: env.DCL_SCENE_KIT === '1' && env.DCL_PREFAB_GRID !== '0',
    fastModels: env.DCL_FAST_MODELS === '1', fastCoordinator: env.DCL_FAST_COORDINATOR === '1',
    earlyModelView: env.DCL_EARLY_MODEL_VIEW === '1', pairLayoutStop: env.DCL_PAIR_LAYOUT_STOP !== '0',
    fastLayout: env.DCL_FAST_LAYOUT === '1',
    phoneOverlap: env.DCL_PHONE_OVERLAP === '0' ? 'off' : env.DCL_PHONE_OVERLAP === 'all' ? 'all' : 'playtest'
  }
}

export interface Measurements {
  schema: 1
  cohort: ReturnType<typeof experiment> & { review?: string; cacheWarming?: string; compactAtTokens?: number }
  exposure: Exposure
  counts: Counts
}

export function observations(startedAt?: number) {
  const counts: Counts = {}
  const add = (key: string, n = 1) => { counts[key] = (counts[key] ?? 0) + n }
  const pending = new Map<string, { name: string; restart: boolean; guide: boolean; importing: boolean; mobile: boolean; leaves: string[]; modelBatch: boolean; grid: boolean }>()
  const pages = new Set<string>()
  let lastWasLayout = false
  const pairedStops = new Set<string>()
  let pairedPhone: { id: string; since: number | undefined; path: 'playtest' | 'editor' } | undefined

  // A compact order returns one editor result per instance, parent first.
  function prefab(request: Record<string, unknown>, leaves: string[], slugs: Map<string, number>, depth = 0): void {
    const grid = request.grid
    const size = object(grid) && typeof grid.columns === 'number' && Number.isInteger(grid.columns) && grid.columns > 0 &&
      typeof grid.rows === 'number' && Number.isInteger(grid.rows) && grid.rows > 0 ? grid.columns * grid.rows : 0
    const instances = depth ? 1 : size || list(request.copies).length || 1
    if (instances > 200 || depth > 12) return add('scene.truncated')
    const slug = text(request.slug)
    if (slug && depth === 0) slugs.set(slug, (slugs.get(slug) ?? 0) + instances)
    for (let i = 0; i < instances; i++) {
      if (leaves.length >= 200) return add('scene.truncated')
      leaves.push('placePrefab')
      add('scene.placePrefab')
      add('scene.leaves')
      add(slug.startsWith('builtin:') ? 'prefab.builtin' : 'prefab.other')
      for (const child of list(request.children)) {
        if (leaves.length >= 200) return add('scene.truncated')
        if (object(child)) prefab(child, leaves, slugs, depth + 1)
      }
    }
  }

  function scene(value: unknown, leaves: string[], slugs: Map<string, number>, depth = 0) {
    if (depth > 16) return add('scene.truncated')
    const request = json(value)
    if (!object(request)) return add('scene.invalid')
    if (request.type === 'batch') {
      add('scene.batches')
      for (const child of list(request.requests)) scene(child, leaves, slugs, depth + 1)
      return
    }
    const op = typeof request.type === 'string' && sceneOperations.has(request.type) ? request.type : 'other'
    if (op === 'placePrefab') {
      add('prefab.orders')
      add('prefab.orderChars', JSON.stringify(request).length)
      if (request.grid !== undefined) add('prefab.gridOrders')
      if (request.copies !== undefined) add('prefab.copyOrders')
      return prefab(request, leaves, slugs)
    }
    leaves.push(op)
    add('scene.' + op)
    add('scene.leaves')
    const keys = op === 'createEntity' && object(request.components) ? Object.keys(request.components)
      : op === 'setComponent' || op === 'removeComponent' ? [request.component] : []
    for (const key of keys) add('component.' + known(key, components) + '.' + op)
  }

  function call(part: Record<string, unknown>) {
    const name = known(part.name, tools)
    const args = object(part.arguments) ? part.arguments : {}
    const leaves: string[] = []
    add('calls.' + name)
    const models = name === 'build_models' ? list(args.models) : []
    const modelBatch = models.length > 1
    if (models.length) {
      const order = modelBatch ? 'orders.batch' : 'orders.single'
      add(order)
      if (models.some(m => object(m) && m.nearSpawn === true)) add(order + 'NearSpawn')
    }
    let grid = false
    if (name === 'scene_request') {
      const orders = counts['prefab.orders']
      const grids = counts['prefab.gridOrders']
      const slugs = new Map<string, number>()
      scene(args.request, leaves, slugs)
      grid = counts['prefab.gridOrders'] !== grids
      if (grid) add('prefab.gridCalls')
      if (counts['prefab.orders'] !== orders) add('prefab.calls')
      if ([...slugs.values()].some(n => n >= 3)) add('prefab.repeatedCalls')
    }
    const restart = (name === 'write_file' || name === 'edit_file') && /\bfrom\s*['"][^'"]*\/localRestart['"]/.test(text(args.content ?? args.new))
    if (restart) add('restart.importAttempt')
    pending.set(text(part.id), {
      restart,
      name, guide: name === 'read_file' && text(args.path).endsWith('/ai.md'),
      importing: name === 'asset_request' && args.action === 'import_prefab',
      mobile: args.target === 'mobile', leaves, modelBatch, grid
    })
    if (name === 'asset_request') add('assets.' + known(args.action, ASSET_ACTIONS))
    if (name === 'asset_request' && args.action === 'import_prefab' && args.ref === 'builtin:camera-rig') add('prefab.cameraRigRequested')
    if (name === 'read_skill' && args.path === 'game-feel/cooking-review.md') add('guide.cooking')
    if (name === 'view' && typeof args.entity === 'string' && args.target === undefined) add('view.entity')
    if (name === 'view') add('view.' + (args.target === 'mobile' ? 'mobile' : args.target === 'editor' ? 'editor' : 'scene'))
    if (name === 'playtest') add('play.' + known(args.action, ['start', 'steps', 'stop']))
    if (name === 'read_skill' || name === 'read_file') {
      const path = text(args.path)
      const page = JSON.stringify([name, path, text(args.query), args.regex === true,
        Number.isInteger(args.offset) ? args.offset : undefined, Number.isInteger(args.limit) ? args.limit : undefined])
      if (pages.has(page)) add(name + '.repeat')
      pages.add(page)
      if (args.query !== undefined) add(name + '.queries')
      if (typeof args.offset === 'number' && args.offset > (name === 'read_file' ? 1 : 0)) add(name + '.offset')
      if (name === 'read_skill') add('guide.' + known(path.split('/')[0], guides))
      if (path.endsWith('/ai.md')) add(name === 'read_file' ? 'read_file.aiGuide' : 'read_skill.projectGuide')
      for (const component of components) if (text(args.query).includes(component)) add('query.' + component)
    }
    if (name === 'plan_game') {
      if (args.singleView === true) add('plan.singleView')
      if (args.creatorScope !== undefined) add('plan.creatorScope')
      if (object(args.footprint)) {
        const { width, depth } = args.footprint
        if (typeof width === 'number' && typeof depth === 'number' && width > 0 && depth > 0 && Number.isFinite(width * depth)) {
          add('plan.footprints')
          add('plan.squareMeters', width * depth)
        }
      }
      if (object(args.modules)) add('orders.planFiles', list(args.modules.files).length)
      if (args.models !== undefined) add('orders.planModels', list(args.models).length)
    }
    if (name === 'build_models') add('orders.directModels', models.length)
    if (name === 'write_modules') add('orders.directFiles', list(args.files).length)
  }

  function observe(message: unknown, receivedAt?: number) {
    if (!object(message)) return
    const blocks = list(message.content).filter(object)
    if (message.role === 'assistant') {
      const calls = blocks.filter(part => part.type === 'toolCall')
      pairedPhone = undefined
      const lead = phoneLead(calls)
      if (lead !== undefined) {
        const path = calls.find(c => c.id === lead)?.name === 'playtest' ? 'playtest' : 'editor'
        add('view.mobileOverlapEligible')
        add('view.mobileGroup.' + path)
        const mobile = calls.find(c => c.name === 'view' && object(c.arguments) && c.arguments.target === 'mobile')
        if (typeof mobile?.id === 'string') pairedPhone = { id: mobile.id, since: receivedAt, path }
      }
      for (const [index, part] of calls.entries()) {
        if (lastWasLayout && part.name === 'playtest' && object(part.arguments) && part.arguments.action === 'stop') {
          add('mobile.stopNext')
          if (index > 0) {
            add('mobile.stopPaired')
            if (typeof part.id === 'string') pairedStops.add(part.id)
          }
        }
        lastWasLayout = part.name === 'mobile_check'
        call(part)
      }
    }
    if (message.role !== 'toolResult') return
    const id = text(message.toolCallId)
    const sent = pending.get(id)
    pending.delete(id)
    if (!sent) add('unmatchedResults')
    const name = sent?.name ?? known(message.toolName, tools)
    const texts = blocks.filter(part => part.type === 'text').map(part => text(part.text))
    const first = texts[0] ?? ''
    if (pairedStops.delete(id) && name === 'playtest' && !message.isError) {
      const result = json(first)
      if (object(result) && result.playing === false) add('mobile.stopConfirmed')
    }
    add('results.' + name)
    add('chars.' + name, texts.reduce((sum, item) => sum + item.length, 0))
    const images = blocks.filter(part => part.type === 'image').length
    if (pairedPhone?.id === id && sent?.mobile) {
      if (!message.isError && images) {
        add('view.mobileGroupPictures')
        add('view.mobileGroupPictures.' + pairedPhone.path)
      }
      if (pairedPhone.since !== undefined && receivedAt !== undefined && receivedAt >= pairedPhone.since) {
        add('view.mobileGroupMs', receivedAt - pairedPhone.since)
        add('view.mobileGroupMs.' + pairedPhone.path, receivedAt - pairedPhone.since)
      }
      pairedPhone = undefined
    }
    if (sent?.importing) {
      const receipt = json(first)
      add('prefabImport.attempts')
      if (message.isError) add('prefabImport.error')
      else if (object(receipt)) {
        if (text(receipt.guide)) add('prefabImport.guide')
        if (object(receipt.paramOptions)) add('prefabImport.options')
      } else add('prefabImport.unknown')
    }
    if (sent?.restart) add(message.isError ? 'restart.writeFailed' : 'restart.written')
    if (sent?.guide) {
      add('prefabGuide.chars', first.length)
      const page = json(first)
      if (message.isError) add('prefabGuide.error')
      else if (!object(page)) add('prefabGuide.unknown')
      else if (page.content === null) add('prefabGuide.missing')
      else if (text(page.content).trim() || text(page.lines).trim() || list(page.matches).length) add('prefabGuide.found')
      else add('prefabGuide.empty')
    }
    if (images) add('images.' + name, images)
    if (name === 'scene_request' && sent) {
      const result = json(first)
      const stop = object(result) ? result.stoppedPlay : undefined
      if (object(stop) && typeof stop.ok === 'boolean') {
        add('edit.stopAttempt')
        add(stop.ok ? 'edit.stopConfirmed' : 'edit.stopFailed')
        if (typeof stop.ms === 'number' && Number.isSafeInteger(stop.ms) && stop.ms >= 0) add('edit.stopMs', stop.ms)
      } else if (first.includes('Could not stop the assistant playtest before editing.')) {
        add('edit.stopAttempt')
        add('edit.stopFailed')
      }
      if (first.includes('The scene is playing. Run playtest stop')) add('edit.playRefused')
      const batch = object(result) && Array.isArray(result.results) ? result.results : undefined
      const shared = object(result) && object(result.same) ? result.same : {}
      let placed = 0
      for (const [index, leaf] of sent.leaves.entries()) {
        const item = batch ? batch[index] : result
        const common = shared[leaf]
        const details = object(item) && object(item.result) ? item.result : item
        const problems = list((object(details) ? details.problems : undefined) ?? (object(common) ? common.problems : undefined))
        if (object(details) && object(details.paramOptions)) add('prefab.options')
        const failures = list((object(details) ? details.failed : undefined) ?? (object(common) ? common.failed : undefined))
        for (const failure of failures) add('componentFailure.' + known(text(failure).split(':')[0], components))
        if ((batch && index >= batch.length) || (!batch && sent.leaves.length > 1)) add('scene.unreported')
        else if (failures.length || (object(item) && (item.ok === false || item.error)) ||
          (!batch && message.isError && sent.leaves.length === 1)) add('sceneFailure.' + leaf)
        else if (problems.length) add('scenePartial.' + leaf)
        else if (batch ? object(item) && item.ok === true : !message.isError && sent.leaves.length === 1 && object(item)) {
          add('sceneSuccess.' + leaf)
          if (leaf === 'placePrefab') placed++
        }
      }
      if (placed && counts['prefab.firstConfirmedMs'] === undefined && startedAt !== undefined && receivedAt !== undefined && receivedAt >= startedAt)
        add('prefab.firstConfirmedMs', receivedAt - startedAt)
      if (sent.grid && !message.isError && batch?.length === sent.leaves.length && placed && placed === sent.leaves.filter(op => op === 'placePrefab').length)
        add('prefab.gridConfirmed')
    }
    if (message.isError) {
      add('errors.' + name)
      if (sent?.modelBatch) {
        add('orders.batchRejected')
        if (first.includes(NEAR_SPAWN_ALONE)) add('orders.batchRejectedNearSpawn')
      }
      if (/did not answer within|timed out/i.test(first)) add('timeout.' + name)
      if (first.includes(BACKGROUND_TIMEOUT)) add('backgroundTimeout.' + name)
      if (first.includes(BACKGROUND_SKIPPED)) add('backgroundSkipped.' + name)
      if (sent?.mobile) {
        if (first.includes(MOBILE_VIEW_INTERRUPTED)) add('view.mobileInterrupted')
        if (first.includes(MOBILE_VIEW_SKIPPED)) add('view.mobileSkipped')
        if (/still loading/i.test(first)) add('view.mobileLoading')
        if (/still loading|open preview|restore the mobile preview|could not open/i.test(first) ||
          first.includes(MOBILE_VIEW_INTERRUPTED) || first.includes(MOBILE_VIEW_SKIPPED)) add('view.mobileUnavailable')
      }
      if (name === 'plan_game' && first.includes('Validation failed')) add('plan.schemaRejected')
      return
    }
    if (name === 'plan_game') {
      add('plan.accepted')
      if (first.includes('Model order failed.')) add('plan.modelOrderFailed')
      if (first.includes('Catalog lookup failed.')) add('plan.catalogFailed')
    }
    if (sent?.mobile && name === 'view' && images) add('view.mobilePicture')
    if (name === 'view' && texts.some(item => item.startsWith('Still building, shown as stand-ins:'))) add('view.standIns')
    if (name === 'build') {
      if (loadedClean(first)) add('build.clean')
      const build = json(first)
      const check = object(build) && object(build.run) ? build.run.check : undefined
      if (object(check) && Array.isArray(check.warnings)) {
        add('ui.checkedBuilds')
        if (check.warnings.some(item => object(item) && item.code === 'ui-missing-element-ids')) add('ui.buildsMissingIds')
        for (const warning of check.warnings) {
          if (object(warning) && warning.code === 'ui-missing-element-ids') add('ui.missingIdFiles')
          if (object(warning) && warning.code === 'ui-drawn-by-hand') add('ui.handDrawnFiles')
        }
      }
    }
    if (name === 'mobile_check') {
      const result = texts.map(json).find(item => object(item) && typeof item.passed === 'boolean')
      add('mobile.' + (!object(result) ? 'unknown' : result.passed ? 'passed' : 'failed'))
      if (!object(result)) return
      if (list(result.issues).some(issue => object(issue) && issue.rule === 'U1')) add('mobile.unmeasured')
      if (counts['mobile.firstVerdictMs'] === undefined && startedAt !== undefined && receivedAt !== undefined && receivedAt >= startedAt)
        add('mobile.firstVerdictMs', receivedAt - startedAt)
      if (object(result.timingMs)) {
        const { start, ready } = result.timingMs
        if (typeof start === 'number' && typeof ready === 'number' && start >= 0 && ready >= 0 && Number.isSafeInteger(start) && Number.isSafeInteger(ready)) {
          if (result.timingMs.layoutOnly === true) add('mobile.layoutOnly')
          add('mobile.timed')
          add('mobile.hudReadyMs', start + ready)
        }
      }
    }
    if (name === 'read_skill' || name === 'read_file' || name === 'search_files') {
      const result = json(first)
      if (object(result) && !message.isError && result.total === 0) {
        if (name === 'search_files') add('search_files.miss')
        if (text(result.hint).includes('regex:true')) add(name + '.regexHint')
      }
      if (object(result) && typeof result.nextOffset === 'number') add(name + '.more')
      if (object(result) && result.total === 0 && Array.isArray(result.matches)) {
        add(name + '.miss')
        if (name === 'read_skill') {
          add('read_skill.missReplyChars', first.length)
          if (text(result.content)) add('read_skill.fallbackChars', text(result.content).length)
          if (Array.isArray(result.sections)) add('read_skill.missIndex')
        }
      }
      for (const component of components) if (first.includes(component)) add('returned.' + component)
    }
  }
  function clickChecks(args: unknown, reply: string, failed: boolean) {
    if (!object(args)) return
    const batch = args.action === 'steps'
    const steps = batch ? list(args.steps) : [args]
    if (!steps.some(step => object(step) && step.action === 'click')) return
    const result = json(reply)
    const outcomes = object(result) ? list(result.steps) : []
    for (const [i, step] of steps.entries()) {
      if (!object(step) || step.action !== 'click') continue
      const prefix = typeof step.button === 'string' ? 'button.' : 'xy.'
      add(prefix + 'requested')
      const outcome = batch ? outcomes[i] : result
      if (failed || (object(outcome) && outcome.ok === false)) add(prefix + 'failed')
      else if (!object(outcome) || (batch && (outcome.action !== 'click' || outcome.ok !== true))) add(prefix + 'unconfirmed')
      else {
        add(prefix + 'dispatched')
        const next = steps[i + 1]
        if (!object(next) || next.action !== 'waitFor') continue
        add(prefix + 'checks')
        const check = outcomes[i + 1]
        if (!object(check) || check.action !== 'waitFor' || typeof check.ok !== 'boolean') add(prefix + 'checkUnknown')
        else {
          add(prefix + (check.ok ? 'checkPassed' : 'checkFailed'))
          if (typeof check.ms === 'number' && Number.isSafeInteger(check.ms) && check.ms >= 0) add(prefix + 'waitMs', check.ms)
        }
      }
    }
  }

  function walkChecks(args: unknown, reply: string) {
    if (!object(args) || !Array.isArray(args.steps)) return
    let result: unknown
    for (const [i, step] of args.steps.entries()) {
      const previous = args.steps[i - 1]
      if (object(step) && step.action === 'waitFor' && typeof step.hud === 'string') {
        add('hudWait.requested')
        result ??= json(reply)
        const wait = object(result) ? list(result.steps)[i] : undefined
        if (!object(wait) || wait.action !== 'waitFor' || typeof wait.ok !== 'boolean') add('hudWait.unconfirmed')
        else {
          add(wait.ok ? 'hudWait.passed' : 'hudWait.failed')
          if (wait.ok && wait.uppercaseLabel === true) add('hudWait.uppercase')
          if (typeof wait.ms === 'number' && Number.isSafeInteger(wait.ms) && wait.ms >= 0) add('hudWait.ms', wait.ms)
        }
      }
      if (object(step) && step.action === 'walk' && step.nearest === 'collectibles') {
        add('pickupWalk.requested')
        result ??= json(reply)
        const walk = object(result) ? list(result.steps)[i] : undefined
        if (!object(walk) || walk.action !== 'walk' || typeof walk.ok !== 'boolean') add('pickupWalk.unconfirmed')
        else {
          add(walk.ok ? 'pickupWalk.arrived' : 'pickupWalk.failed')
          if (typeof walk.ms === 'number' && Number.isSafeInteger(walk.ms) && walk.ms >= 0) add('pickupWalk.ms', walk.ms)
        }
      }
      if (!object(previous) || previous.action !== 'walk' || !object(step) || step.action !== 'waitFor' || step.changes !== true) continue
      add('walkCheck.requested')
      result ??= json(reply)
      const outcome = object(result) ? list(result.steps)[i] : undefined
      if (!object(outcome) || outcome.action !== 'waitFor' || typeof outcome.ok !== 'boolean') {
        add('walkCheck.unconfirmed')
        continue
      }
      add(outcome.ok ? 'walkCheck.passed' : 'walkCheck.failed')
      if (typeof outcome.ms === 'number' && Number.isSafeInteger(outcome.ms) && outcome.ms >= 0) {
        add('walkCheck.timed')
        add('walkCheck.ms', outcome.ms)
      }
    }
  }

  // Include placements made by plan_game and background model jobs, invisible in the coordinator's scene calls.
  function fieldPlacements(args: unknown, reply: string, failed: boolean) {
    const request = object(args) ? args.request : undefined
    if (!object(request)) return
    const batch = request.type === 'batch'
    const orders = batch ? list(request.requests) : [request]
    let result: unknown
    for (const [i, order] of orders.entries()) {
      if (!object(order) || order.type !== 'placePrefab' || order.slug !== 'builtin:collection-field') continue
      add('field.attempts')
      result ??= json(reply)
      const item = batch && object(result) ? list(result.results)[i] : result
      const detail = batch && object(item) ? item.result : item
      if (failed || (object(item) && (item.ok === false || item.error)) || (object(detail) && list(detail.failed).length))
        add('field.failed')
      else if (object(detail) && typeof detail.rootId === 'string') add('field.placed')
      else add('field.unconfirmed')
    }
  }

  function modulesStarted(files: number, at: number) {
    if (counts['files.firstStartMs'] === undefined && startedAt !== undefined && at >= startedAt)
      add('files.firstStartMs', at - startedAt)
    add('files.batches')
    add('files.started', files)
    return (created: number, ms: number, last?: { gapMs: number; slotMs: number; writerMs: number }) => {
      add('files.finishedBatches')
      add('files.created', created)
      add('files.failed', files - created)
      add('files.ms', ms)
      if (last) {
        add('files.multiComplete')
        add('files.lastGapMs', last.gapMs)
        add('files.lastSlotMs', last.slotMs)
        add('files.lastWriterMs', last.writerMs)
      }
    }
  }
  return { add, observe, fieldPlacements, clickChecks, walkChecks, modulesStarted, finish: (): Counts => ({ ...counts, pending: pending.size }) }
}

type Summary = Omit<TurnRecord, 'turnId' | 'projectId' | 'conversation' | 'startedAt' | 'endedAt' | 'steps' | 'prompt' | 'review'>

export function measurementRow(turn: Summary) {
  const timing = turn.timing
  const usage = turn.usage
  const measured = timing?.measurements
  return {
    schema: measured?.schema, source: measured ? 'live' : 'missing',
    cohort: measured?.cohort,
    model: turn.model, responseModel: turn.responseModel,
    exposure: measured?.exposure, counts: measured?.counts,
    outcome: turn.outcome, limit: turn.limit,
    ms: turn.ms, firstTextMs: turn.firstTextMs, firstCleanBuildMs: timing?.firstCleanBuildMs,
    firstEntityPictureMs: timing?.firstEntityPictureMs,
    firstModelQueuedMs: timing?.firstModelQueuedMs,
    toolCalls: turn.toolCalls, failedToolCalls: turn.failedToolCalls,
    cost: usage?.cost, unreported: usage?.unreported, tokens: usage?.tokens,
    checks: timing?.checks, waits: timing?.waits, moduleWaitWallMs: timing?.moduleWaitWallMs, phases: timing?.phases, sentBack: timing?.sentBack
  }
}
export type MeasurementRow = ReturnType<typeof measurementRow>
