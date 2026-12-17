import { actionChecks } from './action-checks'
import { object } from '@dcl-editor/contract'
import { PLAY_EMOTE_PERMISSION } from '@ui/avatar-animations'
import ts from 'typescript'

const hudSlots = ['left', 'top', 'right', 'bottom', 'modal']

function roundWarnings(path: string, source: string): string[] {
  if (!source.includes('runtime/pure/arenaRound') || !source.includes('||')) return []
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest)
  const names = new Set<string>()
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) ||
      !statement.moduleSpecifier.text.endsWith('/runtime/pure/arenaRound')) continue
    const bindings = statement.importClause?.namedBindings
    if (bindings && ts.isNamedImports(bindings)) {
      for (const item of bindings.elements) if ((item.propertyName ?? item.name).text === 'arenaRound') names.add(item.name.text)
    }
  }
  if (!names.size) return []
  const warnings: string[] = []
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
    const line = file.getLineAndCharacterOfPosition(expr.getStart(file)).line + 1
    warnings.push(path + ':' + line + ' — || true makes this predicate always pass. Verify entry before escape, allow safe exits with the fourth arenaRound argument and award only finish() survivors.')
  }
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      const fn = node.expression
      if (ts.isIdentifier(fn) && names.has(fn.text)) node.arguments.slice(2, 4).forEach(check)
      if (ts.isPropertyAccessExpression(fn) && fn.name.text === 'filter' && node.arguments[0]) check(node.arguments[0])
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return warnings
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
  const eligibilityWarnings: string[] = []
  const aimedActions: string[] = []
  let directPlayback = false
  let stop = false
  for (const [path, bytes] of files) {
    if (/^custom\/.+_emote\.glb$/i.test(path)) bundled++
    if (/^animations\/.+_emote\.glb$/i.test(path)) imported++
    if (!/^src\/(?!scripts\/runtime\/)[\w./-]+\.tsx?$/.test(path)) continue
    if (path.startsWith('src/scripts/')) scripts.push(path)
    const source = decode.decode(bytes)
    if (eligibilityWarnings.length < 5) eligibilityWarnings.push(...roundWarnings(path, source).slice(0, 5 - eligibilityWarnings.length))
    const warning = hudWarnings.length < 5 && hudWarning(path, source)
    if (warning) hudWarnings.push(warning)
    if (aimedActions.length < 8 && /\bpointerEventsSystem\.onPointerDown\s*\([^)]{0,800}\bIA_PRIMARY\b/.test(source) &&
        !/\b(?:addInteractions|inputSystem\.(?:isTriggered|isPressed))\s*\(/.test(source)) aimedActions.push(path)
    directPlayback ||= /\btrigger(?:Scene)?Emote\s*\(/.test(source)
    stop ||= /\bstopEmote\s*\(/.test(source)
  }
  const review = permission !== true
    ? 'No confirmed avatar emote permission. If the player performs a manual action, wire its body motion and declare ALLOW_TO_TRIGGER_AVATAR_EMOTE.'
    : !directPlayback && bundled === 0
      ? 'No direct playback found. Check how manual actions move the avatar.'
      : 'Verify each manual action starts and stops its body and prop motion together. Bundled clips may be disabled.'
  return { ...(scripts.length <= 32 ? { scripts } : {}), ...(hudWarnings.length ? { hudWarnings } : {}),
    ...(eligibilityWarnings.length ? { eligibilityWarnings } : {}),
    aimedActions, actions: actionChecks(files, permission, canTurn), permission, bundled, imported, directPlayback, stop, review }
}
