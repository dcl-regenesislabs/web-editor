// far more than the metadata of any real photo takes
const MAX_SEGMENTS = 4096

// Width and height from a PNG or JPEG header, without decoding it.
export function imageSize(image: Uint8Array): { width: number; height: number } | null {
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength)
  if (image.length >= 24 && view.getUint32(0) === 0x89504e47) return { width: view.getUint32(16), height: view.getUint32(20) }
  if (image.length < 4 || view.getUint16(0) !== 0xffd8) return null
  for (let at = 2, segments = 0; at + 9 < image.length && segments < MAX_SEGMENTS; segments++) {
    if (image[at] !== 0xff) return null
    const marker = image[at + 1]
    const length = view.getUint16(at + 2)
    // a start-of-frame segment carries the size; the others are skipped by their length
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) }
    at += 2 + length
  }
  return null
}
