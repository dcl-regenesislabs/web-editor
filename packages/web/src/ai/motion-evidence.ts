import { hidesObjective, ignoresReply } from './feedback-checks'
import { claimWarning } from './decision-claims'
import { pointerBindings } from './pointer-bindings'
import { actionChecks } from './action-checks'
import { object } from '@dcl-editor/contract'
import { PLAY_EMOTE_PERMISSION } from '@ui/avatar-animations'
import ts from 'typescript'
import { transferChecks } from './transfer-checks'

const hudSlots = ['left', 'top', 'right', 'bottom', 'modal']

interface HoldSignals { published: boolean; leave: boolean; write?: string }
interface DecisionSignals { calls: number; readsEarned: boolean }

function goalChecks() {
  const scopes = new Map<ts.Node | undefined, { calls: Set<string>; bodies: Map<string, string> }>()
  function scope(owner?: ts.Node) {
    let entry = scopes.get(owner)
    if (!entry) {
      entry = { calls: new Set(), bodies: new Map() }
      scopes.set(owner, entry)
    }
    return entry
  }
  const predicate = /^winsBy[A-Z][a-zA-Z]{1,24}$/
  function observe(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression
      if (ts.isIdentifier(callee) && predicate.test(callee.text)) scope().calls.add(callee.text)
      if (ts.isPropertyAccessExpression(callee) && callee.expression.kind === ts.SyntaxKind.ThisKeyword && predicate.test(callee.name.text)) {
        const owner = ts.findAncestor(callee, ts.isClassLike)
        if (owner) scope(owner).calls.add(callee.name.text)
      }
      return
    }
    if (!(ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node)) || !node.name ||
        !ts.isIdentifier(node.name) || !predicate.test(node.name.text) || !node.body) return
    const { bodies } = scope(ts.isMethodDeclaration(node) ? node.parent : undefined)
    // Compare syntax without local names, thresholds or theme-specific literals.
    const parts: number[] = []
    function shape(child: ts.Node) {
      parts.push(child.kind)
      ts.forEachChild(child, shape)
      parts.push(-1)
    }
    shape(node.body)
    bodies.set(node.name.text, parts.join(','))
  }
  function report() {
    const checked = new Set<string>()
    const similar = new Set<string>()
    for (const { calls, bodies } of scopes.values()) {
      const used = [...calls].filter(name => bodies.has(name))
      for (const name of used) {
        checked.add(name)
        if (used.some(other => other !== name && bodies.get(other) === bodies.get(name))) similar.add(name)
      }
    }
    return { checked: [...checked], similar: [...similar] }
  }
  return { observe, report }
}

function nextAssignment(statement: ts.Statement, name: string) {
  if (!ts.isBlock(statement.parent)) return
  const block = statement.parent.statements
  const next = block[block.indexOf(statement) + 1]
  if (!next || !ts.isExpressionStatement(next)) return
  const assignment = next.expression
  if (!ts.isBinaryExpression(assignment) || assignment.operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
    !ts.isIdentifier(assignment.left) || assignment.left.text !== name) return
  return assignment.right
}

function restoresProgress(call: ts.CallExpression) {
  const saved = call.arguments[1]
  return saved && !(ts.isNumericLiteral(saved) && saved.text === '0')
}

function forcedOpening(call: ts.CallExpression) {
  const assignment = call.parent
  if (!restoresProgress(call) || !ts.isBinaryExpression(assignment) || assignment.operatorToken.kind !== ts.SyntaxKind.EqualsToken ||
    !ts.isIdentifier(assignment.left) || !ts.isExpressionStatement(assignment.parent)) return false
  const name = assignment.left.text
  const value = nextAssignment(assignment.parent, name)
  return value && ts.isObjectLiteralExpression(value) &&
    value.properties.some(p => ts.isSpreadAssignment(p) && ts.isIdentifier(p.expression) && p.expression.text === name) &&
    value.properties.some(p => ts.isPropertyAssignment(p) && ts.isIdentifier(p.name) && p.name.text === 'stage' &&
      ts.isNumericLiteral(p.initializer) && p.initializer.text === '0')
}

function overwrittenReset(call: ts.CallExpression, initializers: Set<string>) {
  const [state, , event] = call.arguments
  if (!event || !ts.isStringLiteralLike(event) || !['retry', 'restart'].includes(event.text) || !ts.isIdentifier(state)) return
  if (!ts.isVariableDeclaration(call.parent)) return
  const statement = call.parent.parent.parent
  if (!ts.isVariableStatement(statement)) return
  let value = nextAssignment(statement, state.text)
  if (!value) return
  if (ts.isObjectLiteralExpression(value)) {
    if (value.properties.some(p => p.name && ts.isIdentifier(p.name) && p.name.text === 'stage')) return
    const spread = value.properties.find(ts.isSpreadAssignment)
    if (!spread) return
    value = spread.expression
  }
  if (!ts.isCallExpression(value) || !ts.isIdentifier(value.expression) || !initializers.has(value.expression.text)) return
  if (restoresProgress(value)) return value
}

interface RouteSignals { advances: boolean; selects: boolean; updates: boolean; readsRoute: boolean; missingFinale?: boolean; twoStages?: boolean }

interface RoundSignals { result?: string; starts: boolean }

function scriptChecks(path: string, source: string, decision: DecisionSignals, routes: RouteSignals, goals: ReturnType<typeof goalChecks>, lookups: Map<string, string>, pointers: Set<string>, warnings: string[], transfers: ReturnType<typeof transferChecks>, holds: HoldSignals, rounds: RoundSignals) {
  if (!/movePlayerTo|winsBy|onPlayerLeave|holding|runtime\/pure\/(arenaRound|sweep|trap|decision|campaign|roundResult)|\.(?:earned|route)\b|\.\s*(?:me|saved|request|toast|notice|newRound)\b|Billboard|getEntityOrNullByName|\bas\s+unknown\s+as\b|\b(?:broadcast|onBroadcast)\b/.test(source)) return
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true)
  const names = new Set<string>()
  const games = new Set<string>()
  const choices = new Set<string>()
  const publishers = new Set<string>()
  const campaigns = new Set<string>()
  const stageSelectors = new Set<string>()
  const initializers = new Set<string>()
  const restorers = new Set<string>()
  const selectors = new Set<string>()
  const updates = new Set<string>()
  let win: ts.Node | undefined
  let possibleContinue = false
  const engines = new Set<string>()
  const systems = new Set<string>()
  const checkPointer = pointerBindings(file, engines, systems, pointers)
  const labels = new Set<string>()
  const billboards = new Set<string>()
  const facing = new Set<string>()
  const changing = new Map<string, string>()
  const moves = new Set<string>()
  const hazards = new Set<string>()
  const contacts = new Set<string>()
  let sampled: ts.Node | undefined
  let checksPlayer = false
  let checksContact = false
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue
    const spec = statement.moduleSpecifier.text
    const bindings = statement.importClause?.namedBindings
    if (bindings && ts.isNamedImports(bindings)) {
      for (const item of bindings.elements) {
        const imported = (item.propertyName ?? item.name).text
        if (spec === '~system/RestrictedActions' && imported === 'movePlayerTo') moves.add(item.name.text)
        if (spec.endsWith('/runtime/pure/arenaRound') && imported === 'arenaRound') names.add(item.name.text)
        if ((spec.endsWith('/runtime/pure/sweep') && imported === 'sweepAt') ||
          (spec.endsWith('/runtime/pure/trap') && imported === 'trapAt')) hazards.add(item.name.text)
        if (spec.endsWith('/runtime/pure/trap') && imported === 'trapContacts') contacts.add(item.name.text)
        if (spec.endsWith('/runtime/pure/roundResult') && imported === 'publishResult') publishers.add(item.name.text)
        if (spec.endsWith('/runtime/pure/campaign')) {
          if (imported === 'newCampaign') initializers.add(item.name.text)
          if (imported === 'advanceCampaign') campaigns.add(item.name.text)
          if (imported === 'selectStage') stageSelectors.add(item.name.text)
          if (imported === 'resumeRoutes') restorers.add(item.name.text)
          if (imported === 'selectRoute') selectors.add(item.name.text)
          if (imported === 'updateRoutes') updates.add(item.name.text)
        }
        if (spec.endsWith('/runtime/pure/decision') && imported === 'decide') choices.add(item.name.text)
        if (spec.endsWith('/runtime/game') && imported === 'game') games.add(item.name.text)
        if (spec === '@dcl/sdk/ecs' && imported === 'TextShape') labels.add(item.name.text)
        if (spec === '@dcl/sdk/ecs' && imported === 'Billboard') billboards.add(item.name.text)
        if (spec === '@dcl/sdk/ecs' && imported === 'pointerEventsSystem') systems.add(item.name.text)
        if (spec === '@dcl/sdk/ecs' && imported === 'engine') engines.add(item.name.text)
      }
    }
  }
  const hasHud = /\b(?:mountCompactHud|addHudItem)\b/.test(source)
  const location = (node: ts.Node) => path + ':' + (file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1)
  let castReported = false
  let identityReported = false
  let savedReported = false
  function gameProperty(node: ts.PropertyAccessExpression) {
    let base: ts.Expression = node.expression
    while (ts.isAsExpression(base) || ts.isParenthesizedExpression(base)) base = base.expression
    if (!ts.isIdentifier(base) || !games.has(base.text)) return
    if (ts.isCallExpression(node.parent) && node.parent.expression === node) {
      if (node.name.text === 'onPlayerLeave') holds.leave = true
      const data = node.parent.arguments[0]
      if (node.name.text === 'setState' && data && ts.isObjectLiteralExpression(data) &&
          data.properties.some(p => p.name && ts.isIdentifier(p.name) && p.name.text === 'holding')) holds.published = true
    }
    if (node.name.text === 'request' && ignoresReply(node.parent, file))
      warnings.push(location(node) + ' — A refused action can resolve with ok=false. Read the reply in then, show the player the reason and recovery, and reserve catch for connection errors. Check whether the server already sends this feedback.')
    if (node.name.text === 'me' && !identityReported) {
      identityReported = true
      warnings.push(location(node) + ' — game.me is absent. On the client read PlayerIdentityData.getOrNull(engine.PlayerEntity)?.address.toLowerCase() from @dcl/sdk/ecs. Wait for identity before reading per-player state.')
    }
    if (node.name.text === 'saved' && !savedReported) {
      const next = node.parent
      const field = ts.isPropertyAccessExpression(next) && next.name.text
      if (field ? field === 'get' || field === 'set' : base === node.expression) return
      savedReported = true
      warnings.push(location(node) + ' — game.saved is a server API. Read game.saved.get(key) in game.onReady and write game.saved.set(key, value). Assigning fields to the object does not persist them.')
    }
  }
  function check(predicate: ts.Expression) {
    if (!ts.isArrowFunction(predicate) && !ts.isFunctionExpression(predicate)) return
    let expr = predicate.body
    if (ts.isBlock(expr)) {
      const last = expr.statements[expr.statements.length - 1]
      if (!last || !ts.isReturnStatement(last) || !last.expression) return
      expr = last.expression
    }
    while (ts.isParenthesizedExpression(expr)) expr = expr.expression
    if (!ts.isBinaryExpression(expr) || expr.operatorToken.kind !== ts.SyntaxKind.BarBarToken ||
      expr.right.kind !== ts.SyntaxKind.TrueKeyword) return
    warnings.push(location(expr) + ' — || true makes this predicate always pass. Verify entry before escape, allow safe exits with the fourth arenaRound argument and award only finish() survivors.')
  }
  function visit(node: ts.Node) {
    if (hasHud && ts.isIfStatement(node) && hidesObjective(node))
      warnings.push(location(node) + ' — A stored notice takes priority over phase directions. Check where it will expire. After a refusal, purchase or phase change, show the next action and any active deadline.')
    goals.observe(node)
    if (!holds.write && games.size && ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isElementAccessExpression(node.left) && ts.isIdentifier(node.left.argumentExpression) &&
        ts.isPropertyAccessExpression(node.left.expression) && node.left.expression.name.text === 'holding')
      holds.write = location(node)
    if (selectors.size && ts.isObjectLiteralExpression(node) && node.properties.some(ts.isSpreadAssignment)) {
      const keys = new Set(node.properties.flatMap(p => p.name && ts.isIdentifier(p.name) ? [p.name.text] : []))
      if (['route', 'stage', 'revision', 'won'].every(key => keys.has(key)))
        warnings.push(location(node) + ' — Check for a forced route after a rejected selectRoute. Only commit an accepted state. Use routeOptions for availability on both server and HUD.')
    }
    if (ts.isPropertyAccessExpression(node)) {
      gameProperty(node)
      const write = ts.isBinaryExpression(node.parent) && node.parent.left === node &&
        node.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken
      if (!write && node.name.text === 'earned') decision.readsEarned = true
      if (!write && node.name.text === 'route') routes.readsRoute = true
    }
    if (!castReported && ts.isAsExpression(node) && ts.isAsExpression(node.expression) &&
      node.expression.type.kind === ts.SyntaxKind.UnknownKeyword && ts.isIdentifier(node.expression.expression) &&
      games.has(node.expression.expression.text)) {
      castReported = true
      warnings.push(location(node) + ' — Casting game through unknown can hide missing methods. Use game.playerData(player).get() and .set(patch) on the server, and game.broadcast(name, data, player) for a targeted event.')
    }
    if (ts.isCallExpression(node)) {
      if (systems.size) checkPointer(node)
      const fn = node.expression
      if (ts.isIdentifier(fn) && moves.has(fn.text) && ts.isExpressionStatement(node.parent) && ts.isBlock(node.parent.parent)) {
        const statements = node.parent.parent.statements
        const next = statements[statements.indexOf(node.parent) + 1]
        if (next && ts.isExpressionStatement(next) && ts.isCallExpression(next.expression))
          warnings.push(location(node) + ' — Another call follows movePlayerTo immediately. If it announces arrival or grants credit, wait for the player to reach the correct floor. Use roundTransfer and handle missed moves.')
      }
      if (ts.isIdentifier(fn) && publishers.has(fn.text)) rounds.result ??= location(node)
      if (ts.isPropertyAccessExpression(fn) && fn.name.text === 'newRound' &&
        ts.isIdentifier(fn.expression) && games.has(fn.expression.text)) rounds.starts = true
      if (ts.isIdentifier(fn) && initializers.has(fn.text)) {
        if (forcedOpening(node)) warnings.push(location(node) + ' — Check the restored stage. Resetting it to zero can hide earned challenges. Resume from saved clears and offer a separate replay.')
        const count = node.arguments[0]
        if (count && ts.isNumericLiteral(count) && Number(count.text) === 2) routes.twoStages = true
      }
      if (ts.isIdentifier(fn) && stageSelectors.has(fn.text)) {
        const target = node.arguments[2]
        if (target && (!ts.isNumericLiteral(target) || Number(target.text) > 0)) possibleContinue = true
      }
      if (ts.isIdentifier(fn) && campaigns.has(fn.text)) {
        routes.advances = true
        const reset = overwrittenReset(node, initializers)
        if (reset) warnings.push(location(reset) + ' — newCampaign(count, cleared) resumes at the unlocked stage. Use the accepted transition state. For full replay use restart if available. Verify that the world and campaign both return to the opening.')
        const event = node.arguments[2]
        if (!event || !ts.isStringLiteralLike(event) || event.text === 'continue') possibleContinue = true
        else if (event.text === 'win') win = node
        if (event && ts.isStringLiteralLike(event) && event.text === 'continue') {
          const handler = ts.findAncestor(node.parent, ts.isCallExpression)
          if (handler && ts.isCallExpression(handler) && ts.isPropertyAccessExpression(handler.expression) &&
            handler.expression.name.text === 'onRequest' && ts.isIdentifier(handler.expression.expression) &&
            games.has(handler.expression.expression.text)) {
            const request = handler.arguments[0]
            if (request && ts.isStringLiteralLike(request) && /^(restart|retry|replay)$/i.test(request.text))
              warnings.push(location(node) + ' — ' + request.text + ' advances the campaign. Check the button labels. Retry should repeat this stage and keep unlocked access. Continue should advance.')
          }
        }
      }
      if (ts.isIdentifier(fn) && restorers.has(fn.text) && !node.arguments.some(ts.isSpreadElement)) {
        const label = node.arguments[2]
        if (!label || label.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(label) && label.text === 'undefined') ||
          (ts.isStringLiteralLike(label) && !label.text.trim())) routes.missingFinale = true
      }
      if (ts.isIdentifier(fn) && selectors.has(fn.text)) routes.selects = true
      if (ts.isIdentifier(fn) && updates.has(fn.text)) routes.updates = true
      if (ts.isIdentifier(fn) && choices.has(fn.text)) {
        decision.calls++
        const issue = claimWarning(node)
        if (issue) warnings.push(location(node) + ' — ' + issue)
      }
      if (ts.isIdentifier(fn) && hazards.has(fn.text)) sampled ??= node
      if (ts.isIdentifier(fn) && contacts.has(fn.text)) checksContact = true
      if (ts.isIdentifier(fn) && names.has(fn.text)) {
        const [start, ongoing] = node.arguments.slice(2, 4)
        if (start && ongoing && ts.isIdentifier(start) && ts.isIdentifier(ongoing) && start.text === ongoing.text)
          warnings.push(location(node) + ' — Entry and play use the same region. For a race, require a verified start and return winners before the next run. Test waiting at the finish.')
        node.arguments.slice(2, 4).forEach(check)
      }
      if (ts.isPropertyAccessExpression(fn) && node.arguments[0]) {
        if (ts.isIdentifier(fn.expression) && ts.isIdentifier(node.arguments[0])) {
          const entity = node.arguments[0].text
          if (billboards.has(fn.expression.text) && fn.name.text === 'create') facing.add(entity)
          if (labels.has(fn.expression.text) && fn.name.text === 'getMutable' &&
            ts.isPropertyAccessExpression(node.parent) && node.parent.name.text === 'text' &&
            ts.isBinaryExpression(node.parent.parent) && node.parent.parent.left === node.parent &&
            node.parent.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken && !changing.has(entity))
            changing.set(entity, location(node))
        }
        if (ts.isIdentifier(fn.expression) && games.has(fn.expression.text) &&
          (fn.name.text === 'broadcast' || fn.name.text === 'onBroadcast')) transfers.inspect(fn.name.text, node, location(node))
        if (fn.name.text === 'positionOf' && ts.isIdentifier(fn.expression) && games.has(fn.expression.text)) checksPlayer = true
        if (fn.name.text === 'hits') checksContact = true
        if (names.size && fn.name.text === 'filter') check(node.arguments[0])
        if (fn.name.text === 'getEntityOrNullByName' && ts.isIdentifier(fn.expression) && engines.has(fn.expression.text) &&
          ts.isStringLiteralLike(node.arguments[0])) lookups.set(node.arguments[0].text, location(node))
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  for (const [name, at] of changing) {
    if (!facing.has(name)) continue
    warnings.push(at + ' — Check changing billboard text for duplicate feedback. Use native pointer hints for actions and a single HUD notice for results. Keep intentional in-world displays.')
    break
  }
  if (win && !possibleContinue)
    warnings.push(location(win) + ' — This file awards a campaign win without a visible continue transition. Trace how a winner starts the next stage, including handlers in other files. Retry repeats the same stage.')
  if (sampled && checksPlayer && !checksContact)
    warnings.push(location(sampled) + ' — This script samples a moving hazard and reads player positions without calling hits(). Use the sampled pose to check contact. A fixed origin or single axis can hit players outside the visible hazard.')
}

function hidesModal(render: ts.Expression | undefined): boolean {
  if (!render || !(ts.isArrowFunction(render) || ts.isFunctionExpression(render))) return false
  function nullable(value: ts.Expression): boolean {
    if (ts.isParenthesizedExpression(value)) return nullable(value.expression)
    if (ts.isConditionalExpression(value)) return nullable(value.whenTrue) || nullable(value.whenFalse)
    return value.kind === ts.SyntaxKind.NullKeyword
  }
  function hidden(node: ts.Node): boolean {
    if (ts.isFunctionLike(node)) return false
    if (ts.isReturnStatement(node)) return !node.expression || nullable(node.expression)
    return !!ts.forEachChild(node, hidden)
  }
  return ts.isBlock(render.body) ? hidden(render.body) : nullable(render.body)
}

function hudWarning(path: string, source: string): string | undefined {
  if (!source.includes('addHudItem') || !source.includes('runtime/hudLayout')) return
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest)
  const names = new Set<string>()
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) ||
      !/^\.\/runtime\/hudLayout(?:\.tsx?)?$/.test(statement.moduleSpecifier.text)) continue
    const bindings = statement.importClause?.namedBindings
    if (bindings && ts.isNamedImports(bindings)) {
      for (const item of bindings.elements) if ((item.propertyName ?? item.name).text === 'addHudItem') names.add(item.name.text)
    }
  }
  if (!names.size) return
  let symbol: ts.Node | undefined
  function visit(node: ts.Node): string | undefined {
    if (!symbol && (ts.isStringLiteralLike(node) || ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) && /[\u25a0-\u27bf\u{1f300}-\u{1faff}]/u.test(node.text)) symbol = node
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && names.has(node.expression.text)) {
      const slot = node.arguments[0]
      if (slot && ts.isStringLiteralLike(slot) && slot.text === 'modal' && hidesModal(node.arguments[1])) {
        const line = file.getLineAndCharacterOfPosition(slot.getStart(file)).line + 1
        return path + ':' + line + ' — modal render can hide the dialog during phone preview. Move visibility to { open: () => shouldShow() } as the third argument. Always draw the panel with fallback values.'
      }
      if (slot && ts.isStringLiteralLike(slot) && !hudSlots.includes(slot.text)) {
        const line = file.getLineAndCharacterOfPosition(slot.getStart(file)).line + 1
        return path + ':' + line + ' — addHudItem uses an unknown slot. Use ' + hudSlots.join(', ') + '. Put the panel ID in uiTransform.elementId.'
      }
    }
    return ts.forEachChild(node, visit)
  }
  const slot = visit(file)
  if (slot || !symbol) return slot
  const line = file.getLineAndCharacterOfPosition(symbol.getStart(file)).line + 1
  return path + ':' + line + ' — decorative symbols can appear as empty boxes on phones. Check HUD text. Prefer a shared image or a short name for essential cues.'
}

// Static signals only. Neither an imported clip nor a call proves the hands meet the target in Play.
export function motionEvidence(files: ReadonlyMap<string, Uint8Array>) {
  const decode = new TextDecoder()
  let permission: boolean | null = null
  let canTurn = false
  try {
    const scene: unknown = JSON.parse(decode.decode(files.get('scene.json')))
    if (object(scene)) {
      const declared = Array.isArray(scene.requiredPermissions) ? scene.requiredPermissions : []
      permission = declared.includes(PLAY_EMOTE_PERMISSION)
      canTurn = declared.includes('ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE')
    }
  } catch {
    permission = null
  }
  let bundled = 0
  let imported = 0
  const scripts: string[] = []
  const hudWarnings: string[] = []
  const scriptWarnings: string[] = []
  const transfers = transferChecks()
  const rounds: RoundSignals = { starts: false }
  const holds: HoldSignals = { published: false, leave: false }
  const decision = { calls: 0, readsEarned: false }
  const goals = goalChecks()
  const routes: RouteSignals = { advances: false, selects: false, updates: false, readsRoute: false }
  const lookups = new Map<string, string>()
  const pointers = new Set<string>()
  const aimedActions: string[] = []
  let directPlayback = false
  let stop = false
  for (const [path, bytes] of files) {
    if (/^custom\/.+_emote\.glb$/i.test(path)) bundled++
    if (/^animations\/.+_emote\.glb$/i.test(path)) imported++
    if (!/^src\/(?!scripts\/runtime\/)[\w./-]+\.tsx?$/.test(path)) continue
    if (path.startsWith('src/scripts/')) scripts.push(path)
    const source = decode.decode(bytes)
    scriptChecks(path, source, decision, routes, goals, lookups, pointers, scriptWarnings, transfers, holds, rounds)
    const warning = hudWarnings.length < 5 && hudWarning(path, source)
    if (warning) hudWarnings.push(warning)
    if (aimedActions.length < 8 && /\bpointerEventsSystem\.onPointerDown\s*\([^)]{0,800}\bIA_PRIMARY\b/.test(source) &&
        !/\b(?:addInteractions|inputSystem\.(?:isTriggered|isPressed))\s*\(/.test(source)) aimedActions.push(path)
    directPlayback ||= /\btrigger(?:Scene)?Emote\s*\(/.test(source)
    stop ||= /\bstopEmote\s*\(/.test(source)
  }
  scriptWarnings.push(...transfers.warnings())
  if (rounds.result && !rounds.starts && (routes.advances || routes.updates))
    scriptWarnings.push(rounds.result + ' — publishResult keeps the first result per player each round. No game.newRound() call found. Start a new round on each accepted attempt and verify loss then win.')
  if (holds.write && holds.published && !holds.leave)
    scriptWarnings.push(holds.write + ' — Shared holding entries have no visible game.onPlayerLeave handler. Disconnect while carrying. Return temporary items, publish the change and preserve earned rewards.')
  const review = permission !== true
    ? 'No confirmed avatar emote permission. If the player performs a manual action, wire its body motion and declare ALLOW_TO_TRIGGER_AVATAR_EMOTE.'
    : !directPlayback && bundled === 0
      ? 'No direct playback found. Check how manual actions move the avatar.'
      : 'Verify each manual action starts and stops its body and prop motion together. Bundled clips may be disabled.'
  return { ...(scripts.length <= 32 ? { scripts } : {}), ...(hudWarnings.length ? { hudWarnings } : {}),
    ...(scriptWarnings.length ? { scriptWarnings: scriptWarnings.slice(0, 5) } : {}),
    ...(holds.published ? { publishedHolding: true } : {}),
    decision, routes, goals: goals.report(), aimedActions, actions: actionChecks(files, permission, canTurn, lookups, pointers), permission, bundled, imported, directPlayback, stop, review }
}
