import ts from 'typescript'
import { actionChecks } from './action-checks'
import { localSymbols, movementBindings } from './movement-bindings'
import { sdkCallErrors } from './sdk-calls'
import { object, SCENE_DESIGN_PATH } from '@dcl-editor/contract'
import { inspectModel } from '@ui/model-info'
import { PLAY_EMOTE_PERMISSION } from '@ui/avatar-animations'
import { runtimeModuleOf } from '@ui/prefabs/vendoring'

function booleanLiteral(node: ts.Node) {
  return node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword
}

type MotionRefs = Record<'starts' | 'stops' | 'paths' | 'identifiers', Set<string>>

function hidesAllAvatars(call: ts.CallExpression): boolean {
  const fn = call.expression
  if (!ts.isPropertyAccessExpression(fn) || !ts.isIdentifier(fn.expression) || fn.expression.text !== 'AvatarModifierArea' ||
    (fn.name.text !== 'create' && fn.name.text !== 'createOrReplace')) return false
  const area = call.arguments[1]
  if (!area || !ts.isObjectLiteralExpression(area)) return false
  let hides = false
  for (const prop of area.properties) {
    if (ts.isSpreadAssignment(prop) || (ts.isShorthandPropertyAssignment(prop) && prop.name.text === 'excludeIds')) return false
    if (!ts.isPropertyAssignment(prop) || !(ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name))) continue
    const value = prop.initializer
    if (prop.name.text === 'excludeIds' && (!ts.isArrayLiteralExpression(value) || value.elements.length)) return false
    if (prop.name.text === 'modifiers' && ts.isArrayLiteralExpression(value))
      hides = value.elements.some(v => ts.isPropertyAccessExpression(v) && v.name.text === 'AMT_HIDE_AVATARS')
  }
  return hides
}

function leavesJogEnabled(node: ts.ObjectLiteralExpression): boolean {
  const parent = node.parent
  const standard = ts.isPropertyAssignment(parent) && parent.name.getText() === 'standard'
  const factory = ts.isCallExpression(parent) && parent.expression.getText() === 'InputModifier.Mode.Standard'
  if (!standard && !factory) return false
  const flags = new Set<string>()
  for (const field of node.properties) {
    if (!ts.isPropertyAssignment(field) || !booleanLiteral(field.initializer)) return false
    if (field.initializer.kind === ts.SyntaxKind.TrueKeyword) flags.add(field.name.getText())
  }
  return flags.has('disableWalk') && flags.has('disableRun') && !flags.has('disableJog') && !flags.has('disableAll')
}

function collectMotion(file: ts.SourceFile, { starts, stops, paths, identifiers }: MotionRefs) {
  let hides = false
  let jog = false
  const imports = new Map<string, string>()
  const namespaces = new Set<string>()
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.importClause?.isTypeOnly) continue
    const spec = statement.moduleSpecifier.text
    if (spec !== '~runtime/avatarAction' && runtimeModuleOf(spec, file.fileName) !== 'avatarAction.ts') continue
    const names = statement.importClause?.namedBindings
    if (names && ts.isNamespaceImport(names)) namespaces.add(names.name.text)
    if (names && ts.isNamedImports(names)) {
      for (const spec of names.elements) if (!spec.isTypeOnly) imports.set(spec.name.text, spec.propertyName?.text ?? spec.name.text)
    }
  }
  function visit(node: ts.Node) {
    if (ts.isStringLiteralLike(node)) paths.add(node.text)
    if (ts.isIdentifier(node)) identifiers.add(node.text)
    if (ts.isObjectLiteralExpression(node)) jog ||= leavesJogEnabled(node)
    if (ts.isCallExpression(node)) {
      hides ||= hidesAllAvatars(node)
      const fn = node.expression
      const name = ts.isIdentifier(fn) ? imports.get(fn.text)
        : ts.isPropertyAccessExpression(fn) && ts.isIdentifier(fn.expression) && namespaces.has(fn.expression.text) ? fn.name.text : undefined
      const [id, src, loop, upper] = node.arguments
      if (name && id && ts.isStringLiteralLike(id)) {
        if (name === 'stopAction') stops.add(id.text)
        if (name === 'playAction' && src && ts.isStringLiteralLike(src) && loop && booleanLiteral(loop) &&
            (!upper || booleanLiteral(upper))) {
          starts.add(JSON.stringify([id.text, src.text, loop.kind === ts.SyntaxKind.TrueKeyword, upper?.kind === ts.SyntaxKind.TrueKeyword]))
        }
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return { hides, jog }
}

// Static signals only. Neither an imported clip nor a call proves the hands meet the target in Play.
export function reviewScripts(files: ReadonlyMap<string, Uint8Array>, args: Record<string, unknown>) {
  const { plannedActions, plannedAvatarClips: plannedClips, modelBuilds } = args
  const reviewMotion = args.reviewMotion === true
  const changed = new Set(Array.isArray(args.written) ? args.written : [])
  const designChanged = changed.has(SCENE_DESIGN_PATH)
  const sdkFiles: ts.SourceFile[] = []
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
  const scripts = new Map<string, ts.SourceFile>()
  let stop = false
  const issues: string[] = []
  const blockers: string[] = []
  const starts = new Set<string>()
  const stops = new Set<string>()
  const bound = Array.isArray(plannedActions) ? plannedActions.filter(object).filter(a => a.avatar === 'clip') : []
  const clips = Array.isArray(plannedClips) ? plannedClips.filter(object) : []
  const paths = new Set<string>()
  const identifiers = new Set<string>()
  const moving = clips.some(c => c.playback === 'movement' && bound.some(a => a.id === c.action))
  for (const [path, bytes] of files) {
    if (!reviewMotion && !designChanged && !changed.has(path)) continue
    if (/^custom\/.+_emote\.glb$/i.test(path)) bundled++
    if (/^animations\/.+_emote\.glb$/i.test(path)) imported++
    if (!/^src\/(?!scripts\/runtime\/)[\w./-]+\.tsx?$/.test(path)) continue
    const source = decode.decode(bytes)
    if (reviewMotion) {
      if (aimedActions.length < 8 && /\bpointerEventsSystem\.onPointerDown\s*\([^)]{0,800}\bIA_PRIMARY\b/.test(source) &&
          !/\b(?:addInteractions|inputSystem\.(?:isTriggered|isPressed))\s*\(/.test(source)) aimedActions.push(path)
      directPlayback ||= /\btrigger(?:Scene)?Emote\s*\(/.test(source)
      stop ||= /\bstopEmote\s*\(/.test(source)
    }
    const consumesDesign = (changed.has(path) || designChanged) && source.includes('/sceneDesign')
    const checkSdk = consumesDesign || (changed.has(path) && (source.includes('@dcl/sdk/math') ||
      source.includes('@dcl/sdk/network') || source.includes('@dcl/sdk/platform') ||
      (source.includes('@dcl/sdk/ecs') && (source.includes('Name') || source.includes('getEntitiesWith')))))
    const checkMotion = reviewMotion && (clips.length || source.includes('AvatarMovement') || source.includes('InputModifier') ||
      (bound.length && source.includes('avatarAction')) || (plannedActions && source.includes('AMT_HIDE_AVATARS')))
    if (!checkSdk && !checkMotion) continue
    const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true)
    scripts.set(path, file)
    if (checkSdk) sdkFiles.push(file)
    if (!checkMotion) continue
    const { hides, jog } = collectMotion(file, { starts, stops, paths, identifiers })
    if (jog && source.includes('InputModifier'))
      issues.push(path + ' still allows jogging. For stationary actions use lockTravel from ./runtime/playerControls or set disableJog too.')
    if (moving && hides) blockers.push(path + ' sets AMT_HIDE_AVATARS without exclusions. Remove it or exclude the player ID.')
  }
  const design = files.get(SCENE_DESIGN_PATH)
  if (design && sdkFiles.length && !scripts.has(SCENE_DESIGN_PATH))
    scripts.set(SCENE_DESIGN_PATH, ts.createSourceFile(SCENE_DESIGN_PATH, decode.decode(design), ts.ScriptTarget.Latest, true))
  const symbols = sdkFiles.length ? localSymbols(scripts) : undefined
  const errors = symbols && sdkCallErrors(sdkFiles, symbols)
  const sdkErrors = errors?.length ? errors : undefined
  if (!reviewMotion) return { sdkErrors }
  const { assigned: movement, paths: movementPaths, sampled, released } = movementBindings(scripts, symbols)
  if (!released && moving) {
    blockers.push('Release movement with AvatarMovement.deleteFrom(engine.PlayerEntity) on exit and reset.')
  }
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
        if (typeof clip.path !== 'string' || !movementPaths.has(clip.path))
          blockers.push(action.id + ' needs AvatarMovement on the player with ' + clip.path + '. Use a literal path or local constant for animation.src.')
        else if (clip.control && !sampled.has(clip.path))
          blockers.push(action.id + ' needs animation.playbackTime from the live control sample. A fixed pose cannot follow the handle.')
        else if (clip.cycle && !sampled.has(clip.path))
          blockers.push(action.id + ' needs animation.playbackTime from cycle.advance(frame.elapsed, turnsPerSecond). Use speed:0 and the same sample for moving parts.')
        continue
      }
      if (clip.swing) {
        if (!identifiers.has('createHeldTool')) blockers.push(action.id + ' needs createHeldTool from ./runtime/heldTool with sceneDesign.heldTools.')
        if (!permission) blockers.push(action.id + ' needs ALLOW_TO_TRIGGER_AVATAR_EMOTE.')
        continue
      }
      const args = JSON.stringify([action.id, clip.path, clip.loop, clip.upperBody === true])
      if (!starts.has(args)) blockers.push('Import playAction from ./runtime/avatarAction and call playAction(' + args.slice(1, -1) + ') on entry.')
      if (!stops.has(String(action.id))) blockers.push('Call stopAction(' + JSON.stringify(action.id) + ') on exit or interruption.')
      if (!permission) blockers.push(action.id + ' needs ALLOW_TO_TRIGGER_AVATAR_EMOTE.')
    }
  }
  const actions = actionChecks(files, permission, canTurn, plannedActions, modelBuilds, blockers)
  if (Array.isArray(plannedClips)) {
    for (const clip of plannedClips) {
      if (!object(clip) || typeof clip.path !== 'string') continue
      if (!files.has(clip.path)) issues.push('Missing avatar file ' + clip.path)
      else if (!clip.swing && !paths.has(clip.path)) issues.push('No script reference found for ' + clip.path + '. Check the action controller.')
    }
    if (plannedClips.some(c => object(c) && c.playback === 'movement') && !movement) {
      issues.push('No player movement animation found. Bind the moving clips on engine.PlayerEntity via AvatarMovement.')
    }
    if (plannedClips.some(c => object(c) && c.playback === 'emote' && !c.swing) && ((!identifiers.has('triggerSceneEmote') && !starts.size) || !permission)) {
      issues.push('Check triggerSceneEmote and ALLOW_TO_TRIGGER_AVATAR_EMOTE for the planned scene emote.')
    }
  }
  if (identifiers.has('AMT_HIDE_AVATARS')) issues.push('Check AMT_HIDE_AVATARS. Keep the player and their wearables visible.')
  directPlayback ||= starts.size > 0 || identifiers.has('createHeldTool')
  stop ||= stops.size > 0 || identifiers.has('createHeldTool')
  const review = movement && !directPlayback && bundled === 0
    ? 'Check the movement animation path, transitions and release of AvatarMovement on exit.'
    : permission !== true
      ? 'No confirmed avatar emote permission. If the player performs a manual action, wire its body motion and declare ALLOW_TO_TRIGGER_AVATAR_EMOTE.'
      : !directPlayback && bundled === 0
        ? 'No direct playback found. Check how manual actions move the avatar.'
        : 'Verify each manual action starts and stops its body and prop motion together. Bundled clips may be disabled.'
  return { sdkErrors, avatarMotion: { blockers, issues, aimedActions, actions, permission, bundled, imported, directPlayback, movement, stop, review } }
}
