// The pixels of the sheets a Living HUD is cut from (living-sheet.ts): the separate things drawn on one, and how far
// what fills a vessel reaches in it, and
// where words fit on the opened parcel.
import { LEVEL_STEPS, type Face, type VesselLevel } from '../../../kit/runtime-modules/pure/livingArt'
import type { Box, Pixels } from './ui-sheet-pixels'

// things are told apart on a grid this coarse, so a hairline gap does not split one
const GRID = 4
// the least of the sheet a thing covers, and how near a loose bit (a spark, a crumb) has to be to belong to one
const LEAST_SHARE = 0.004
const NEAR = 12

/** One thing on a sheet: its box, and whether a pixel of the sheet is part of it. */
export interface Thing extends Box { has(x: number, y: number): boolean }

/** The separate things on a sheet whose backdrop is cleared, largest first, each with the loose bits beside it. */
export function thingsOn({ data, width, height }: Pixels): Thing[] {
  const cols = Math.ceil(width / GRID), rows = Math.ceil(height / GRID)
  const owner = new Int32Array(cols * rows).fill(-1)
  const solid = new Uint8Array(cols * rows)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 128) solid[Math.floor(y / GRID) * cols + Math.floor(x / GRID)] = 1
  const blobs: Array<{ cells: number[]; x0: number; y0: number; x1: number; y1: number }> = []
  for (let start = 0; start < solid.length; start++) {
    if (solid[start] === 0 || owner[start] !== -1) continue
    const blob = { cells: [start], x0: cols, y0: rows, x1: 0, y1: 0 }
    owner[start] = blobs.length
    for (let i = 0; i < blob.cells.length; i++) {
      const col = blob.cells[i] % cols, row = (blob.cells[i] - col) / cols
      blob.x0 = Math.min(blob.x0, col); blob.x1 = Math.max(blob.x1, col); blob.y0 = Math.min(blob.y0, row); blob.y1 = Math.max(blob.y1, row)
      for (const [c, r] of [[col - 1, row], [col + 1, row], [col, row - 1], [col, row + 1]]) {
        const next = r * cols + c
        if (c < 0 || r < 0 || c >= cols || r >= rows || solid[next] === 0 || owner[next] !== -1) continue
        owner[next] = blobs.length
        blob.cells.push(next)
      }
    }
    blobs.push(blob)
  }
  const order = blobs.map((_, i) => i).sort((a, b) => blobs[b].cells.length - blobs[a].cells.length)
  const large = order.filter((i) => blobs[i].cells.length >= LEAST_SHARE * solid.length)
  const parts = new Map(large.map((i) => [i, new Set([i])]))
  for (const i of order) {
    if (parts.has(i)) continue
    const bit = blobs[i]
    let best: number | undefined, reach = NEAR
    for (const at of large) {
      const thing = blobs[at]
      const gap = Math.max(thing.x0 - bit.x1, bit.x0 - thing.x1, thing.y0 - bit.y1, bit.y0 - thing.y1)
      if (gap < reach) { reach = gap; best = at }
    }
    if (best !== undefined) parts.get(best)?.add(i)
  }
  return large.map((i) => {
    const own = parts.get(i) ?? new Set([i])
    const has = (x: number, y: number): boolean => own.has(owner[Math.floor(y / GRID) * cols + Math.floor(x / GRID)])
    let x0 = width, y0 = height, x1 = 0, y1 = 0
    for (const at of own) {
      const { x0: left, y0: top, x1: right, y1: foot } = blobs[at]
      for (let y = top * GRID; y < Math.min(height, (foot + 1) * GRID); y++) for (let x = left * GRID; x < Math.min(width, (right + 1) * GRID); x++) {
        if (data[(y * width + x) * 4 + 3] <= 128 || !has(x, y)) continue
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
      }
    }
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, has }
  })
}

const CHANGED = 80
// the least of the picture's width that has to change on a line for what fills the vessel to be on it
const LEAST_WIDE = 0.18
// the least of the picture's height it has to fill, so a hit shows
const LEAST_TALL = 0.35

const MOST_CROSSED = 0.14

/** What fills a vessel, from its full and empty pictures, with the colour of it; null when the two hardly differ. */
export function vesselLevel(full: Pixels, empty: Pixels): { level: VesselLevel; color: [number, number, number] } | null {
  const { width, height } = full
  const lines: Array<[number, number] | null> = []
  for (let y = 0; y < height; y++) {
    const changed: number[] = []
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (full.data[i + 3] < 200 || empty.data[i + 3] < 200) continue
      if (Math.abs(full.data[i] - empty.data[i]) + Math.abs(full.data[i + 1] - empty.data[i + 1]) + Math.abs(full.data[i + 2] - empty.data[i + 2]) > CHANGED) changed.push(x)
    }
    // the outermost fiftieth aside: an outline drawn a little differently is not what fills it
    lines.push(changed.length < width * LEAST_WIDE ? null : [changed[Math.floor(changed.length * 0.02)], changed[Math.ceil(changed.length * 0.98) - 1]])
  }
  let top = 0, foot = -1
  for (let y = 0, from = -1, missed = 0; y <= height; y++) {
    if (y < height && lines[y] !== null) { if (from === -1) from = y; missed = 0; continue }
    // a highlight, a belt or a seal can cross a few lines
    if (from !== -1 && (y === height || ++missed > height * MOST_CROSSED)) {
      const last = y - missed
      if (last - from > foot - top) { top = from; foot = last }
      from = -1
      missed = 0
    }
  }
  if (foot - top < height * LEAST_TALL) return null
  const lineAt = (y: number): [number, number] => {
    for (let away = 0; away < height; away++) for (const at of [y - away, y + away]) { const line = lines[at]; if (at >= top && at <= foot && line != null) return line }
    return [0, width]
  }
  const edges = Array.from({ length: LEVEL_STEPS }, (_, i): [number, number] => {
    const [left, right] = lineAt(Math.min(foot, Math.round(top + (foot - top) * i / (LEVEL_STEPS - 1))))
    return [left / width, (right + 1) / width]
  })
  // the middle of the colours that changed, so a seal or a highlight does not tint it
  const seen: [number[], number[], number[]] = [[], [], []]
  for (let y = top; y <= foot; y += 3) {
    const line = lines[y]
    if (line === null) continue
    for (let x = line[0]; x <= line[1]; x += 3) {
      const i = (y * width + x) * 4
      if (Math.abs(full.data[i] - empty.data[i]) + Math.abs(full.data[i + 1] - empty.data[i + 1]) + Math.abs(full.data[i + 2] - empty.data[i + 2]) > CHANGED) seen.forEach((channel, at) => channel.push(full.data[i + at]))
    }
  }
  const middle = (channel: number[]): number => channel.sort((a, b) => a - b)[Math.floor(channel.length / 2)]
  return { level: { top: top / height, foot: foot / height, edges }, color: [middle(seen[0]), middle(seen[1]), middle(seen[2])] }
}

const CALM = 75
// the share of a line that has to be of the face's colour, and the least of the picture the face covers
const CALM_LINE = 0.94
const LEAST_FACE = { wide: 0.5, tall: 0.36 }

/** The calm part of the opened parcel around its middle, with its colour; null when it is too small for words. */
export function calmFace({ data, width, height }: Pixels): { face: Face; color: [number, number, number] } | null {
  const samples: Array<[number, number, number]> = []
  for (let y = Math.round(height * 0.4); y < height * 0.65; y += 3) for (let x = Math.round(width * 0.3); x < width * 0.7; x += 3) {
    const i = (y * width + x) * 4
    if (data[i + 3] > 200) samples.push([data[i], data[i + 1], data[i + 2]])
  }
  if (samples.length === 0) return null
  const middle = (channel: 0 | 1 | 2): number => samples.map((sample) => sample[channel]).sort((a, b) => a - b)[Math.floor(samples.length / 2)]
  const color: [number, number, number] = [middle(0), middle(1), middle(2)]
  const calm = (x: number, y: number): boolean => {
    const i = (y * width + x) * 4
    return data[i + 3] > 200 && Math.abs(data[i] - color[0]) + Math.abs(data[i + 1] - color[1]) + Math.abs(data[i + 2] - color[2]) < CALM
  }
  const line = (from: number, to: number, at: (step: number) => boolean): boolean => {
    let found = 0
    for (let step = from; step < to; step++) if (at(step)) found++
    return found >= (to - from) * CALM_LINE
  }
  const centre = Math.round(height * 0.53), near = Math.round(width * 0.25), far = Math.round(width * 0.75)
  let top = centre, foot = centre
  while (top > 0 && line(near, far, (x) => calm(x, top - 1))) top--
  while (foot < height && line(near, far, (x) => calm(x, foot))) foot++
  if (foot - top < height * LEAST_FACE.tall) return null
  let left = near, right = far
  while (left > 0 && line(top, foot, (y) => calm(left - 1, y))) left--
  while (right < width && line(top, foot, (y) => calm(right, y))) right++
  return right - left < width * LEAST_FACE.wide ? null : { face: { left: left / width, top: top / height, right: right / width, foot: foot / height }, color }
}
