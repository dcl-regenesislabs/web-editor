// Where a guest's scene may stand in a pool world: a square of parcels of its own.
// Zones are handed out from the far corner inward, away from 0,0 where the NAME's own
// scenes are, so the first ones lent are also the ones an explorer that reads only the
// first page of /scenes (bevy-explorer update_scene_urns: 100, oldest first) still loads.

// Worlds accepts parcels from -150 to 150 on both axes (worlds-content-server coordinates)
const WORLD_MIN = -150
const WORLD_MAX = 150

export interface Zone {
  /** The lowest corner. */
  x: number
  y: number
  /** Parcels per side. */
  size: number
}

/** Every zone, in lending order. */
export function createZones(size: number, keepClear: number): Zone[] {
  const zones: Zone[] = []
  for (let y = WORLD_MIN; y + size - 1 <= WORLD_MAX; y += size) {
    for (let x = WORLD_MIN; x + size - 1 <= WORLD_MAX; x += size) {
      const clear = x > keepClear || x + size - 1 < -keepClear || y > keepClear || y + size - 1 < -keepClear
      if (clear) zones.push({ x, y, size })
    }
  }
  return zones
}

export function contains(zone: Zone, parcel: string): boolean {
  const [x, y] = parcel.split(',').map(Number)
  return x >= zone.x && x < zone.x + zone.size && y >= zone.y && y < zone.y + zone.size
}

export const sameZone = (a: Zone, b: Zone): boolean => a.x === b.x && a.y === b.y

export const overlaps = (a: Zone, b: Zone): boolean =>
  a.x < b.x + b.size && b.x < a.x + a.size && a.y < b.y + b.size && b.y < a.y + a.size

export function parcelsOf(zone: Zone): string[] {
  const all: string[] = []
  for (let dy = 0; dy < zone.size; dy++) for (let dx = 0; dx < zone.size; dx++) all.push(`${zone.x + dx},${zone.y + dy}`)
  return all
}
