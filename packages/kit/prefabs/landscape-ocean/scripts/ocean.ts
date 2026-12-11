// The Ocean: Cozy Fishing's sea (fishing-islands, waterPond.ts) over the whole scene, whatever its size.
// Five see-through layers stacked between the explorer's ground and the surface, each bobbing and slowly
// drifting on its own beat; the lowest is nearly opaque and reads as the sea floor.
//
// The explorer draws its ground at height 0 in every parcel and hides what is under it, so the sea stands
// on it: the surface is SEA_LEVEL up, and an Island prefab rises out of it. The water covers every parcel
// in scene.json, wherever the Ocean itself is placed, one tile per parcel under a root per layer.
//
// Past the scene's edge the explorer draws its own ground and the horizon, so a reef walls the scene in:
// a piece on every outer side of every parcel (reef/reef_<n>.glb, made by scripts/generate-terrain.mjs),
// its back on the edge and its sandy foot in the water, with a collider players cannot climb past.
//
// The layers drift by shrinking a little about the scene's middle rather than turning: a phone's explorer
// draws past the scene's edge what a desktop one clips. Every motion is set here each frame rather than by
// tweens: the mobile client skips TweenSequence. The entities are never removed: the explorer crashes
// removing one that carried GltfNodeModifiers.
import {
  ColliderLayer,
  GltfContainer,
  GltfNodeModifiers,
  Material,
  MaterialTransparencyMode,
  TextureFilterMode,
  TextureWrapMode,
  Transform,
  engine,
  type Entity
} from '@dcl/sdk/ecs'
import { Color4, Quaternion } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'
import { isMobile } from '@dcl/sdk/platform'
import { getSceneInformation } from '~system/Runtime'
import { PARCEL_M, driftMin, reefPieces, seaTiles, type SeaTiles } from './pure/sea'

// SEA_LEVEL in scripts/generate-terrain.mjs, which the Island is built around
const SEA_LEVEL = 1.2

// Cozy Fishing's layers, fitted into the sea's depth: height, turn, opacity, and when its motion starts
const LAYERS: Array<{ height: number; turn: number; alpha: number; phase: number }> = [
  { height: SEA_LEVEL, turn: 0, alpha: 0.1, phase: 0 },
  { height: 0.95, turn: 90, alpha: 0.35, phase: 2 },
  { height: 0.7, turn: -90, alpha: 0.55, phase: 4 },
  { height: 0.4, turn: -90, alpha: 0.7, phase: 6 },
  { height: 0.06, turn: 90, alpha: 0.98, phase: 7 }
]
const TEAL = Color4.create(0x2d / 255, 0x77 / 255, 0x71 / 255, 1)
const BOB_M = 0.1
const BOB_S = 10
// out and back over this long
const DRIFT_S = 180
// mobile reports its platform a moment after the scene starts
const PLATFORM_SETTLE_S = 5

// one sea per scene: a second Ocean placed by mistake would stack another
let claimed = false

interface Layer {
  root: Entity
  tiles: Entity[]
}

export class Ocean {
  private layers: Layer[] = []
  private sea: SeaTiles | null = null
  private time = 0
  private mobile: boolean | null = null
  private base = ''

  constructor(
    public src: string,
    public entity: Entity
  ) {}

  start(): void {
    // the sea is something to look at; a Multiplayer Server has no screen
    if (isServer()) return
    if (claimed) {
      console.log('[ocean] the scene already has an Ocean; this one adds nothing')
      return
    }
    claimed = true
    this.base = prefabBase(this.src)
    getSceneInformation({})
      .then((info) => this.build(info.metadataJson))
      .catch((error: unknown) => {
        console.log(`[ocean] could not read the scene's parcels, filling a 2×2 scene: ${String(error)}`)
        this.build('')
      })
  }

  private build(metadataJson: string): void {
    const sea = seaTiles(metadataJson)
    this.sea = sea
    for (const layer of LAYERS) {
      const root = engine.addEntity()
      Transform.create(root, { position: { x: sea.centre.x, y: layer.height, z: sea.centre.z } })
      const tiles = sea.tiles.map((tile) => {
        const water = engine.addEntity()
        Transform.create(water, {
          parent: root,
          position: { x: tile.x - sea.centre.x, y: 0, z: tile.z - sea.centre.z },
          rotation: Quaternion.fromEulerDegrees(0, layer.turn, 0),
          scale: { x: PARCEL_M, y: 1, z: PARCEL_M }
        })
        GltfContainer.create(water, {
          src: this.asset('sea_plane.glb'),
          visibleMeshesCollisionMask: ColliderLayer.CL_NONE,
          invisibleMeshesCollisionMask: ColliderLayer.CL_NONE
        })
        return water
      })
      this.layers.push({ root, tiles })
    }
    for (const piece of reefPieces(metadataJson)) {
      const reef = engine.addEntity()
      Transform.create(reef, {
        position: { x: piece.x, y: 0, z: piece.z },
        rotation: Quaternion.fromEulerDegrees(0, piece.yaw, 0)
      })
      GltfContainer.create(reef, {
        src: `${this.base === '' ? '' : `${this.base}/`}reef/reef_${piece.variant}.glb`,
        visibleMeshesCollisionMask: ColliderLayer.CL_NONE,
        invisibleMeshesCollisionMask: ColliderLayer.CL_PHYSICS
      })
    }
    this.paint()
    engine.addSystem((dt) => this.tick(dt))
  }

  private asset(file: string): string {
    return `${this.base === '' ? '' : `${this.base}/`}water/${file}`
  }

  private tick(dt: number): void {
    const sea = this.sea
    if (sea === null) return
    this.time += dt
    if (this.time < PLATFORM_SETTLE_S) this.paint()
    const smallest = driftMin(sea.span)
    LAYERS.forEach((layer, i) => {
      const t = this.time + layer.phase
      const transform = Transform.getMutable(this.layers[i].root)
      transform.position.y = layer.height + BOB_M * wave01(t / BOB_S)
      const size = 1 - (1 - smallest) * wave01(t / DRIFT_S)
      transform.scale.x = size
      transform.scale.z = size
    })
  }

  // Desktop draws the water's ripples with a normal map; a phone has none, so it gets a painted texture.
  private paint(): void {
    const mobile = isMobile()
    if (mobile === this.mobile) return
    this.mobile = mobile
    LAYERS.forEach((layer, i) => {
      for (const tile of this.layers[i].tiles) {
        GltfNodeModifiers.createOrReplace(tile, {
          modifiers: [{
            path: '',
            castShadows: false,
            material: {
              material: {
                $case: 'pbr',
                pbr: {
                  castShadows: false,
                  roughness: 0.0001,
                  metallic: 0.8,
                  albedoColor: mobile ? Color4.create(1, 1, 1, layer.alpha) : Color4.create(TEAL.r, TEAL.g, TEAL.b, layer.alpha),
                  transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
                  texture: mobile ? Material.Texture.Common({ src: this.asset('water.png'), wrapMode: TextureWrapMode.TWM_REPEAT }) : undefined,
                  bumpTexture: Material.Texture.Common({
                    src: this.asset('PoolBake_normal.png'),
                    wrapMode: TextureWrapMode.TWM_REPEAT,
                    filterMode: TextureFilterMode.TFM_BILINEAR
                  })
                }
              }
            }
          }]
        })
      }
    })
  }
}

// the prefab's folder from the script's src (sdk-commands passes the script's directory, a file path also works)
function prefabBase(src: string): string {
  const slash = src.lastIndexOf('/')
  const dir = (/\.tsx?$/.test(src) && slash > -1 ? src.slice(0, slash) : src).replace(/\/+$/, '')
  if (dir === 'scripts') return ''
  return dir.endsWith('/scripts') ? dir.slice(0, -'/scripts'.length) : dir
}

/** 0 → 1 → 0 over one unit of `cycles`, eased like a sine. */
function wave01(cycles: number): number {
  return 0.5 - 0.5 * Math.cos(cycles * 2 * Math.PI)
}
