// Builds faster copies of the Resource Node's mining swing, for players whose upgrade makes them gather faster.
// A scene emote plays at its own speed (triggerSceneEmote takes none), so a faster swing is another file: the same
// animation with every keyframe time divided by the speed. gatherFeel picks the copy that matches a gather's pace.
//
//   node scripts/generate-fast-swings.mjs   writes packages/kit/prefabs/resource-node/emotes/Mine_<speed>_emote.glb
//
// The output is deterministic: scripts/generate-fast-swings.test.mjs regenerates every copy and checks the committed
// files are byte-identical. Only the keyframe times (the animation samplers' inputs) and their accessors' min/max
// change; the "_emote.glb" ending is what makes the explorer play a file as an emote.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EMOTES = path.join(ROOT, 'packages/kit/prefabs/resource-node/emotes')
export const SOURCE_GLB = path.join(EMOTES, 'Mine_emote.glb')

/** The copies made, by speed: 1.5, 2 and 2.5 times the swing, the pace of levels 1–3 at 50% a level. */
export const FAST_SWINGS = [1.5, 2, 2.5].map((speed) => ({ speed, file: path.join(EMOTES, `Mine_${Math.round(speed * 100)}_emote.glb`) }))

const JSON_CHUNK = 0x4e4f534a
const BIN_CHUNK = 0x004e4942

export function readGlbChunks(bytes) {
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'))
  const binAt = 20 + bytes.readUInt32LE(12)
  const bin = Buffer.from(bytes.subarray(binAt + 8, binAt + 8 + bytes.readUInt32LE(binAt)))
  return { json, bin }
}

function writeGlbChunks(json, bin) {
  let text = Buffer.from(JSON.stringify(json), 'utf8')
  if (text.length % 4 !== 0) text = Buffer.concat([text, Buffer.alloc(4 - (text.length % 4), 0x20)])
  const pad = bin.length % 4 === 0 ? bin : Buffer.concat([bin, Buffer.alloc(4 - (bin.length % 4))])
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546c67, 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(12 + 8 + text.length + 8 + pad.length, 8)
  const chunk = (type, data) => {
    const head = Buffer.alloc(8)
    head.writeUInt32LE(data.length, 0)
    head.writeUInt32LE(type, 4)
    return Buffer.concat([head, data])
  }
  return Buffer.concat([header, chunk(JSON_CHUNK, text), chunk(BIN_CHUNK, pad)])
}

/** The emote's bytes with its animation `speed` times faster. */
export function fasterEmote(bytes, speed) {
  const { json, bin } = readGlbChunks(bytes)
  const inputs = new Set((json.animations ?? []).flatMap((animation) => animation.samplers.map((sampler) => sampler.input)))
  for (const index of inputs) {
    const accessor = json.accessors[index]
    const view = json.bufferViews[accessor.bufferView]
    const at = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
    for (let i = 0; i < accessor.count; i++) bin.writeFloatLE(bin.readFloatLE(at + i * 4) / speed, at + i * 4)
    accessor.min = accessor.min.map((t) => t / speed)
    accessor.max = accessor.max.map((t) => t / speed)
  }
  return writeGlbChunks(json, bin)
}

/** How long the emote's animation lasts, in seconds. */
export function emoteSeconds(bytes) {
  const { json } = readGlbChunks(bytes)
  return Math.max(...(json.animations ?? []).flatMap((animation) => animation.samplers.map((sampler) => json.accessors[sampler.input].max[0])))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const source = fs.readFileSync(SOURCE_GLB)
  for (const { speed, file } of FAST_SWINGS) {
    const out = fasterEmote(source, speed)
    fs.writeFileSync(file, out)
    console.log(`${path.relative(ROOT, file)}: ${speed}x, ${(out.length / 1024).toFixed(1)} KB`)
  }
}
