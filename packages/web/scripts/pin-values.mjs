// What the explorer pins of a build: the hash of editor.js and the entity of the editor scene.
import crypto from 'node:crypto'

export function pinValues(editorJs, about) {
  const urn = about?.configurations?.scenesUrn?.[0]
  const scene = typeof urn === 'string' ? /^urn:decentraland:entity:([^?]+)/.exec(urn)?.[1] : undefined
  if (scene === undefined) throw new Error('scene/about names no scene entity')
  return { integrity: `sha384-${crypto.createHash('sha384').update(editorJs).digest('base64')}`, scene }
}
