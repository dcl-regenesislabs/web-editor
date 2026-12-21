import { actionChecks } from './action-checks'
import { object } from '@dcl-editor/contract'
import { PLAY_EMOTE_PERMISSION } from '@ui/avatar-animations'

// Static signals only. Neither an imported clip nor a call proves the hands meet the target in Play.
export function motionEvidence(files: ReadonlyMap<string, Uint8Array>, plannedActions?: unknown) {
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
  for (const [path, bytes] of files) {
    if (/^custom\/.+_emote\.glb$/i.test(path)) bundled++
    if (/^animations\/.+_emote\.glb$/i.test(path)) imported++
    if (!/^src\/(?!scripts\/runtime\/)[\w./-]+\.tsx?$/.test(path)) continue
    const source = decode.decode(bytes)
    if (aimedActions.length < 8 && /\bpointerEventsSystem\.onPointerDown\s*\([^)]{0,800}\bIA_PRIMARY\b/.test(source) &&
        !/\b(?:addInteractions|inputSystem\.(?:isTriggered|isPressed))\s*\(/.test(source)) aimedActions.push(path)
    directPlayback ||= /\btrigger(?:Scene)?Emote\s*\(/.test(source)
    movement ||= /\bAvatarMovement\.(?:create|createOrReplace|getMutable)\s*\(/.test(source) && /\banimation\s*[:=]/.test(source)
    stop ||= /\bstopEmote\s*\(/.test(source)
  }
  const review = movement && !directPlayback && bundled === 0
    ? 'Check the movement animation path, transitions and release of AvatarMovement on exit.'
    : permission !== true
      ? 'No confirmed avatar emote permission. If the player performs a manual action, wire its body motion and declare ALLOW_TO_TRIGGER_AVATAR_EMOTE.'
      : !directPlayback && bundled === 0
        ? 'No direct playback found. Check how manual actions move the avatar.'
        : 'Verify each manual action starts and stops its body and prop motion together. Bundled clips may be disabled.'
  return { aimedActions, actions: actionChecks(files, permission, canTurn, plannedActions), permission, bundled, imported, directPlayback, movement, stop, review }
}
