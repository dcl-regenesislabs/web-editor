export const RATE = 48000

/** A stereo 16-bit WAV of `level(t)`, with a chunk before the data as real files have. */
export function wav(seconds: number, level: (t: number) => number): Uint8Array {
  const frames = Math.round(seconds * RATE)
  const data = Buffer.alloc(frames * 4)
  for (let i = 0; i < frames; i++) {
    const sample = Math.round(level(i / RATE) * 32767)
    data.writeInt16LE(sample, i * 4)
    data.writeInt16LE(sample, i * 4 + 2)
  }
  const header = Buffer.alloc(20 + 16 + 8 + 4 + 8)
  header.write('RIFF', 0); header.writeUInt32LE(header.length - 8 + data.length, 4); header.write('WAVE', 8)
  header.write('fmt ', 12); header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22); header.writeUInt32LE(RATE, 24)
  header.writeUInt32LE(RATE * 4, 28); header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34)
  header.write('LIST', 36); header.writeUInt32LE(4, 40)
  header.write('data', 48); header.writeUInt32LE(data.length, 52)
  return new Uint8Array(Buffer.concat([header, data]))
}
export const tone = (t: number, hz = 440) => 0.3 * Math.sin(2 * Math.PI * hz * t)
