import { actionChecks } from './action-checks'
import { object } from '@dcl-editor/contract'
import { PLAY_EMOTE_PERMISSION } from '@ui/avatar-animations'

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
  const aimedActions: string[] = []
  let directPlayback = false
  let stop = false
  for (const [path, bytes] of files) {
    if (/^custom\/.+_emote\.glb$/i.test(path)) bundled++
    if (/^animations\/.+_emote\.glb$/i.test(path)) imported++
    if (!/^src\/(?!scripts\/runtime\/)[\w./-]+\.tsx?$/.test(path)) continue
    if (path.startsWith('src/scripts/')) scripts.push(path)
    const source = decode.decode(bytes)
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
  return { ...(scripts.length <= 32 ? { scripts } : {}), aimedActions, actions: actionChecks(files, permission, canTurn), permission, bundled, imported, directPlayback, stop, review }
}
