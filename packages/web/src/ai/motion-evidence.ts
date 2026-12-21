import ts from 'typescript'
import { actionChecks } from './action-checks'
import { object } from '@dcl-editor/contract'
import { PLAY_EMOTE_PERMISSION } from '@ui/avatar-animations'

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
  const paths = new Set<string>()
  let hidesPlayers = false
  let usesPlayer = false
  let sceneEmote = false
  for (const [path, bytes] of files) {
    if (/^custom\/.+_emote\.glb$/i.test(path)) bundled++
    if (/^animations\/.+_emote\.glb$/i.test(path)) imported++
    if (!/^src\/(?!scripts\/runtime\/)[\w./-]+\.tsx?$/.test(path)) continue
    const source = decode.decode(bytes)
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
  if (Array.isArray(plannedClips)) {
    for (const clip of plannedClips) {
      if (!object(clip) || typeof clip.path !== 'string') continue
      if (!files.has(clip.path)) issues.push('Missing avatar file ' + clip.path)
      else if (!paths.has(clip.path)) issues.push('No script reference found for ' + clip.path + '. Check the action controller.')
    }
    if (plannedClips.some(c => object(c) && c.playback === 'movement') && (!movement || !usesPlayer)) {
      issues.push('No player movement animation found. Bind the moving clips on engine.PlayerEntity via AvatarMovement.')
    }
    if (plannedClips.some(c => object(c) && c.playback === 'emote') && (!sceneEmote || !permission)) {
      issues.push('Check triggerSceneEmote and ALLOW_TO_TRIGGER_AVATAR_EMOTE for the planned stationary motion.')
    }
  }
  if (hidesPlayers) issues.push('Check AMT_HIDE_AVATARS. Keep the player visible unless the creator requested a separate character.')
  const review = movement && !directPlayback && bundled === 0
    ? 'Check the movement animation path, transitions and release of AvatarMovement on exit.'
    : permission !== true
      ? 'No confirmed avatar emote permission. If the player performs a manual action, wire its body motion and declare ALLOW_TO_TRIGGER_AVATAR_EMOTE.'
      : !directPlayback && bundled === 0
        ? 'No direct playback found. Check how manual actions move the avatar.'
        : 'Verify each manual action starts and stops its body and prop motion together. Bundled clips may be disabled.'
  return { issues, aimedActions, actions: actionChecks(files, permission, canTurn, plannedActions), permission, bundled, imported, directPlayback, movement, stop, review }
}
