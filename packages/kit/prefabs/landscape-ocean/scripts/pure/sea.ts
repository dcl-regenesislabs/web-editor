// Where the Ocean's water and reef go, from the scene's scene.json: one tile per parcel the scene owns, in the
// scene's own metres (0,0 is the base parcel's south-west corner), and the middle of the rectangle around
// them, which the layers drift about.

export const PARCEL_M = 16
// REEF_DEPTH in scripts/generate-terrain.mjs: how far a reef piece reaches back from its origin
export const REEF_DEPTH = 3.2
// what a reef piece leaves between its back and the scene's edge
const REEF_MARGIN_M = 0.2
export const REEF_VARIANTS = 2

export interface SeaTiles {
  /** each tile's centre */
  tiles: Array<{ x: number; z: number }>
  centre: { x: number; z: number }
  /** the rectangle's longer side, in metres */
  span: number
}

export interface ReefPiece {
  x: number
  z: number
  /** the turn about y that points the piece's back at the edge */
  yaw: number
  /** 1-based, reef/reef_<variant>.glb */
  variant: number
}

const parcel = (value: unknown): { x: number; y: number } | null => {
  if (typeof value !== 'string') return null
  const [x, y] = value.split(',').map((n) => Number(n.trim()))
  return Number.isInteger(x) && Number.isInteger(y) ? { x, y } : null
}

/** The tiles for a scene's metadata JSON; a 2×2 scene from the origin when it cannot be read. */
export function seaTiles(metadataJson: string): SeaTiles {
  const { parcels, origin } = sceneParcels(metadataJson)
  const tiles = parcels.map((p) => ({ x: (p.x - origin.x) * PARCEL_M + PARCEL_M / 2, z: (p.y - origin.y) * PARCEL_M + PARCEL_M / 2 }))
  const xs = tiles.map((t) => t.x), zs = tiles.map((t) => t.z)
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  return {
    tiles,
    centre: { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 },
    span: Math.max(maxX - minX, maxZ - minZ) + PARCEL_M
  }
}

/** A reef piece on every side of a parcel that no other parcel of the scene shares: the scene's outline. */
export function reefPieces(metadataJson: string): ReefPiece[] {
  const { parcels, origin } = sceneParcels(metadataJson)
  const owned = new Set(parcels.map((p) => `${p.x},${p.y}`))
  const sides = [{ dx: 0, dy: 1, yaw: 0 }, { dx: 1, dy: 0, yaw: 90 }, { dx: 0, dy: -1, yaw: 180 }, { dx: -1, dy: 0, yaw: -90 }]
  const reach = PARCEL_M / 2 - REEF_DEPTH - REEF_MARGIN_M
  const pieces: ReefPiece[] = []
  for (const p of parcels) {
    const cx = (p.x - origin.x) * PARCEL_M + PARCEL_M / 2, cz = (p.y - origin.y) * PARCEL_M + PARCEL_M / 2
    sides.forEach(({ dx, dy, yaw }, i) => {
      if (owned.has(`${p.x + dx},${p.y + dy}`)) return
      const variant = 1 + (((p.x + p.y + i) % REEF_VARIANTS) + REEF_VARIANTS) % REEF_VARIANTS
      pieces.push({ x: cx + dx * reach, z: cz + dy * reach, yaw, variant })
    })
  }
  return pieces
}

function sceneParcels(metadataJson: string): { parcels: Array<{ x: number; y: number }>; origin: { x: number; y: number } } {
  let parcels: Array<{ x: number; y: number }> = []
  let base: { x: number; y: number } | null = null
  try {
    const scene = (JSON.parse(metadataJson) as { scene?: { parcels?: unknown; base?: unknown } }).scene
    parcels = (Array.isArray(scene?.parcels) ? scene.parcels : []).map(parcel).filter((p): p is { x: number; y: number } => p !== null)
    base = parcel(scene?.base)
  } catch {
    parcels = []
  }
  if (parcels.length === 0) parcels = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }]
  return { parcels, origin: base ?? parcels[0] }
}

/** How small the layers drift to: 6% of the scene, never a gap at its edges wider than 0.8 m. */
export function driftMin(span: number): number {
  return 1 - Math.min(0.06, 1.6 / span)
}
