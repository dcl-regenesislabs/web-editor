import type { ThreeReply, ThreeRequest } from './protocol'
import { fitTextures } from './texture-delivery'
import { simplifyGeneratedGlb } from './simplify-glb'

self.onmessage = (event: MessageEvent) => {
  const port = event.ports[0]
  if (event.data !== 'optimize' || !port) return
  port.onmessage = async ({ data }: MessageEvent<ThreeRequest>) => {
    if (data.kind !== 'optimize') return
    try {
      const source = new Uint8Array(data.bytes)
      const mesh = data.ratio === 1 ? source : (await simplifyGeneratedGlb(source, data.ratio)).bytes
      const bytes = data.detail === 'high' || data.ratio === 1 ? await fitTextures(mesh) : mesh
      const glb = bytes.buffer instanceof ArrayBuffer && bytes.byteLength === bytes.buffer.byteLength
        ? bytes.buffer : bytes.slice().buffer
      port.postMessage({ kind: 'optimized', glb } satisfies ThreeReply, [glb])
    } catch (error) {
      port.postMessage({ kind: 'failed', error: error instanceof Error ? error.message : String(error) } satisfies ThreeReply)
    }
  }
  port.postMessage({ kind: 'ready' } satisfies ThreeReply)
}
