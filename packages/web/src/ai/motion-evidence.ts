import ts from 'typescript'
import { actionChecks } from './action-checks'
import { object } from '@dcl-editor/contract'
import { inspectModel } from '@ui/model-info'
import { PLAY_EMOTE_PERMISSION } from '@ui/avatar-animations'

function booleanLiteral(node: ts.Node) {
  return node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword
}

function actionCalls(path: string, source: string, starts: Set<string>, stops: Set<string>) {
  if (!source.includes('avatarAction')) return
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest)
  const imports = new Map<string, string>()
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.importClause?.isTypeOnly || !['./runtime/avatarAction', './scripts/runtime/avatarAction', '~runtime/avatarAction'].includes(statement.moduleSpecifier.text)) continue
    const names = statement.importClause?.namedBindings
    if (names && ts.isNamedImports(names)) {
      for (const spec of names.elements) if (!spec.isTypeOnly) imports.set(spec.name.text, spec.propertyName?.text ?? spec.name.text)
    }
  }
  function visit(node: ts.Node) {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && imports.has(node.expression.text)) {
      const [id, src, loop, upper] = node.arguments
      if (id && ts.isStringLiteralLike(id)) {
        if (imports.get(node.expression.text) === 'stopAction') stops.add(id.text)
        if (imports.get(node.expression.text) === 'playAction' && src && ts.isStringLiteralLike(src) && loop && booleanLiteral(loop) &&
            (!upper || booleanLiteral(upper))) {
          starts.add(JSON.stringify([id.text, src.text, loop.kind === ts.SyntaxKind.TrueKeyword, upper?.kind === ts.SyntaxKind.TrueKeyword]))
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
}

// Static signals only. Neither an imported clip nor a call proves the hands meet the target in Play.
export function motionEvidence(files: ReadonlyMap<string, Uint8Array>, plannedActions?: unknown, plannedClips?: unknown) {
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
  const aimedActions: string[] = []
  let directPlayback = false
  let movement = false
  let stop = false
  const issues: string[] = []
  const blockers: string[] = []
  const starts = new Set<string>()
  const stops = new Set<string>()
  const bound = Array.isArray(plannedActions) ? plannedActions.filter(object).filter(a => a.avatar === 'clip') : []
  const paths = new Set<string>()
  let hidesPlayers = false
  let usesPlayer = false
  let sceneEmote = false
  for (const [path, bytes] of files) {
    if (/^custom\/.+_emote\.glb$/i.test(path)) bundled++
    if (/^animations\/.+_emote\.glb$/i.test(path)) imported++
    if (!/^src\/(?!scripts\/runtime\/)[\w./-]+\.tsx?$/.test(path)) continue
    const source = decode.decode(bytes)
    if (bound.length) actionCalls(path, source, starts, stops)
    if ((Array.isArray(plannedClips) && plannedClips.length) || (plannedActions && source.includes('AMT_HIDE_AVATARS'))) {
      const scan = ts.createScanner(ts.ScriptTarget.Latest, true, ts.LanguageVariant.Standard, source)
      for (let token = scan.scan(); token !== ts.SyntaxKind.EndOfFileToken; token = scan.scan()) {
        if (token === ts.SyntaxKind.StringLiteral || token === ts.SyntaxKind.NoSubstitutionTemplateLiteral) paths.add(scan.getTokenValue())
        if (token !== ts.SyntaxKind.Identifier) continue
        const id = scan.getTokenText()
        usesPlayer ||= id === 'PlayerEntity'
        hidesPlayers ||= id === 'AMT_HIDE_AVATARS'
        sceneEmote ||= id === 'triggerSceneEmote'
      }
    }
    if (aimedActions.length < 8 && /\bpointerEventsSystem\.onPointerDown\s*\([^)]{0,800}\bIA_PRIMARY\b/.test(source) &&
        !/\b(?:addInteractions|inputSystem\.(?:isTriggered|isPressed))\s*\(/.test(source)) aimedActions.push(path)
    directPlayback ||= /\btrigger(?:Scene)?Emote\s*\(/.test(source)
    movement ||= /\bAvatarMovement\.(?:create|createOrReplace|getMutable)\s*\(/.test(source) && /\banimation\s*[:=]/.test(source)
    stop ||= /\bstopEmote\s*\(/.test(source)
  }
  const clips = Array.isArray(plannedClips) ? plannedClips.filter(object) : []
  for (const action of bound) {
    const matches = clips.filter(c => c.action === action.id)
    if (!matches.length) blockers.push(action.id + ' needs a planned avatar clip.')
    for (const clip of matches) {
      const bytes = typeof clip.path === 'string' && files.get(clip.path)
      if (!bytes) blockers.push(action.id + ' is missing ' + clip.path)
      else {
        try {
          if (!inspectModel(bytes).clipDetails.some(c => c.tracks && c.keyframes && (clip.playback === 'movement' || c.changing !== false)))
            blockers.push(action.id + ' has no animated tracks in ' + clip.path)
        } catch {
          blockers.push(action.id + ' cannot read ' + clip.path)
        }
      }
      if (clip.playback === 'movement') {
        if (!movement || !usesPlayer || typeof clip.path !== 'string' || !paths.has(clip.path))
          blockers.push(action.id + ' needs AvatarMovement on the player with ' + clip.path)
        continue
      }
      const args = JSON.stringify([action.id, clip.path, clip.loop, clip.upperBody === true])
      if (!starts.has(args)) blockers.push('Import playAction from ./runtime/avatarAction and call playAction(' + args.slice(1, -1) + ') on entry.')
      if (!stops.has(String(action.id))) blockers.push('Call stopAction(' + JSON.stringify(action.id) + ') on exit or interruption.')
      if (!permission) blockers.push(action.id + ' needs ALLOW_TO_TRIGGER_AVATAR_EMOTE.')
    }
  }
  const actions = actionChecks(files, permission, canTurn, plannedActions, blockers)
  if (Array.isArray(plannedClips)) {
    for (const clip of plannedClips) {
      if (!object(clip) || typeof clip.path !== 'string') continue
      if (!files.has(clip.path)) issues.push('Missing avatar file ' + clip.path)
      else if (!paths.has(clip.path)) issues.push('No script reference found for ' + clip.path + '. Check the action controller.')
    }
    if (plannedClips.some(c => object(c) && c.playback === 'movement') && (!movement || !usesPlayer)) {
      issues.push('No player movement animation found. Bind the moving clips on engine.PlayerEntity via AvatarMovement.')
    }
    if (plannedClips.some(c => object(c) && c.playback === 'emote') && ((!sceneEmote && !starts.size) || !permission)) {
      issues.push('Check triggerSceneEmote and ALLOW_TO_TRIGGER_AVATAR_EMOTE for the planned scene emote.')
    }
  }
  if (hidesPlayers) issues.push('Check AMT_HIDE_AVATARS. Keep the player visible unless the creator requested a separate character.')
  directPlayback ||= starts.size > 0
  stop ||= stops.size > 0
  const review = movement && !directPlayback && bundled === 0
    ? 'Check the movement animation path, transitions and release of AvatarMovement on exit.'
    : permission !== true
      ? 'No confirmed avatar emote permission. If the player performs a manual action, wire its body motion and declare ALLOW_TO_TRIGGER_AVATAR_EMOTE.'
      : !directPlayback && bundled === 0
        ? 'No direct playback found. Check how manual actions move the avatar.'
        : 'Verify each manual action starts and stops its body and prop motion together. Bundled clips may be disabled.'
  return { blockers, issues, aimedActions, actions, permission, bundled, imported, directPlayback, movement, stop, review }
}
