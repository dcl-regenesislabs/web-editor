import { previewContentId, previewEntityId } from '../../packages/scene-compiler/src/preview-ids.ts'

// The editor opens after the first world loads. Seed one parcel in the explorer's preview cache.
export function localRealm(editorUrl) {
  const url = new URL(editorUrl)
  if (url.protocol !== 'http:' || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    || url.pathname !== '/' || url.username || url.password) throw new Error('Local realm requires a loopback editor')
  const project = 'benchmark-landing'
  const realm = new URL(`/preview/${project}/`, url).href
  const file = 'bin/index.js'
  const hash = previewContentId(project, file, '1')
  const parcels = ['0,0']
  const entity = {
    id: previewEntityId(project), type: 'scene', version: 'v3', timestamp: 1,
    pointers: parcels, content: [{ file, hash }],
    metadata: { ecs7: true, runtimeVersion: '7', main: file, scene: { base: parcels[0], parcels } }
  }
  const script = `const engine = require('~system/EngineApi')
module.exports.onStart = async () => {}
module.exports.onUpdate = () => engine.crdtSendToRenderer({ data: new Uint8Array(0) })`
  url.searchParams.set('guest', '1')
  url.searchParams.set('realm', realm)
  return { url: url.href, realm, entries: [
    { url: realm + 'content/contents/' + hash, body: btoa(script) },
    { url: realm + '__manifest', body: btoa(JSON.stringify({ version: 1, entity })) }
  ] }
}
