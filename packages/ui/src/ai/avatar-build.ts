import { modelSlug } from '@dcl-editor/contract'
import { avatarAnimations, downloadAnimation, PLAY_EMOTE_PERMISSION } from '../avatar-animations'
import { avatarTemplate } from '../avatar-animations/bake'
import { dataLayerSaveFileBytes } from '../engine/datalayer'
import { readOptionalProjectFile } from '../engine/read-project-file'
import { sha256Hex } from '../prefabs/hashes'
import { ignoreModelScripts, modelSource } from './model-source'
import { runModelWorker } from './code-model'

async function saveNew(path: string, bytes: Uint8Array, signal: AbortSignal) {
  const existing = await readOptionalProjectFile(path)
  signal.throwIfAborted()
  if (!existing) await dataLayerSaveFileBytes(path, bytes)
  else if (existing.length !== bytes.length || !existing.every((value, i) => bytes[i] === value)) {
    throw Error(path + ' already has different content. Choose another name.')
  }
}

export async function buildAvatar(request: Record<string, unknown>, signal: AbortSignal, needEditMode: (signal: AbortSignal) => Promise<void>) {
  const joints = request.joints
  if (request.avatar !== true || Object.keys(request).some(key => !['type', 'avatar', 'name', 'loop', 'joint', 'joints', 'code', 'script'].includes(key)) ||
      (joints !== undefined && (request.joint !== undefined || !Array.isArray(joints) || !joints.length ||
        !joints.every(j => typeof j === 'string') || new Set(joints).size !== joints.length)) ||
      (request.joint !== undefined && (typeof request.joint !== 'string' || !request.joint)) ||
      (request.loop !== undefined && typeof request.loop !== 'boolean')) {
    throw Error('Use buildModel with avatar:true, name, optional loop and code or script. Avatar clips have no placement.')
  }
  const name = typeof request.name === 'string' ? modelSlug(request.name) : ''
  if (!name || name.length > 44) throw Error('Choose a short avatar motion name using 1–44 letters or digits.')
  const { code, script } = await modelSource(request)
  const template = avatarAnimations.find(entry => entry.ref === 'editor:chop')
  if (template?.source !== 'editor') throw Error('The avatar rig is unavailable.')
  const rig = avatarTemplate(await downloadAnimation(template, signal))
  const loop = request.loop === true
  const reply = await runModelWorker({ kind: 'build', name, code, avatar: rig.nodes, loop }, signal)
  if (reply.kind !== 'posed') throw Error(reply.kind === 'failed' ? String(reply.error).slice(0, 2000) : 'Missing avatar poses.')
  const { bytes, clip, seconds, frames, trace, traces } = rig.exportClip(name, reply.samples, loop, request.joint ?? joints)
  const path = `animations/${name}-${(await sha256Hex(bytes)).slice(0, 8)}_emote.glb`
  const source = new TextEncoder().encode(code)
  const scriptPath = script ?? `models/src/motion-${name}-${(await sha256Hex(source)).slice(0, 8)}.js`
  await needEditMode(signal)
  await ignoreModelScripts()
  await needEditMode(signal)
  if (!script) await saveNew(scriptPath, source, signal)
  await saveNew(path, bytes, signal)
  return {
    path, script: scriptPath, clips: [clip], seconds, frames, loop, bytes: bytes.length, trace, traces, fixedHands: reply.fixedHands,
    stationaryPermission: PLAY_EMOTE_PERMISSION,
    usage: 'File ready. For stationary playback declare the permission and use triggerSceneEmote. To play it on an NPC set this path as expressionTriggerId on its AvatarShape. For custom Bevy locomotion read game-feel/avatar-motion.md.'
  }
}
