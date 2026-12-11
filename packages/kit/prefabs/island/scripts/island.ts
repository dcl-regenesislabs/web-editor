// An Island's shore: two rings of foam rolling off it into the Ocean's water and fading, half a wave apart,
// as Cozy Fishing's islands do (fishing-islands, islands.ts). wave.glb is a band around this island's own
// shoreline (scripts/generate-terrain.mjs); it is scaled about the island's middle from hidden inside the
// sand out past the shore, while its foam fades by raising the material's alpha cut-off.
//
// The rings are the island's children, so moving or resizing the island carries them. Every motion is set
// here each frame: the mobile client skips TweenSequence. The entities are never removed: the explorer
// crashes removing one that carried GltfNodeModifiers.
import {
  ColliderLayer,
  GltfContainer,
  GltfNodeModifiers,
  Material,
  MaterialTransparencyMode,
  TextureWrapMode,
  Transform,
  engine,
  type Entity
} from '@dcl/sdk/ecs'
import { Color3, Color4 } from '@dcl/sdk/math'
import { isServer } from '@dcl/sdk/network'

// SEA_LEVEL in scripts/generate-terrain.mjs, the Ocean's surface
const SEA_LEVEL = 1.2
// above the water's highest bob (the Ocean's BOB_M, 0.1 m), so the foam never flickers into the surface
const FOAM_LIFT_M = 0.13
const WAVE_PERIOD_S = 4.5
// at the end of each wave the ring is drawn back inside the island before the next one starts to show
const WAVE_RETURN_S = 0.3
const WAVE_OUT_S = WAVE_PERIOD_S - WAVE_RETURN_S
const WAVE_HIDDEN_SCALE = 0.83
// RING_MAX_SCALE in scripts/generate-terrain.mjs
const WAVE_SHORE_SCALE = 1.01
// the explorer keeps one material per set of values: a fade in steps reuses them instead of making one a frame
const FADE_STEPS = 24

interface Wave {
  entity: Entity
  elapsed: number
  fade: number
}

export class Island {
  private waves: Wave[] = []
  private rim = ''

  constructor(
    public src: string,
    public entity: Entity
  ) {}

  start(): void {
    // the foam is something to look at; a Multiplayer Server has no screen
    if (isServer()) return
    const base = prefabBase(this.src)
    const asset = (file: string): string => `${base === '' ? '' : `${base}/`}water/${file}`
    this.rim = asset('wave_island_rim.png')
    for (const delay of [0, WAVE_PERIOD_S / 2]) {
      const ring = engine.addEntity()
      Transform.create(ring, {
        parent: this.entity,
        position: { x: 0, y: SEA_LEVEL + FOAM_LIFT_M, z: 0 },
        scale: { x: WAVE_HIDDEN_SCALE, y: 1, z: WAVE_HIDDEN_SCALE }
      })
      GltfContainer.create(ring, {
        src: asset('wave.glb'),
        visibleMeshesCollisionMask: ColliderLayer.CL_NONE,
        invisibleMeshesCollisionMask: ColliderLayer.CL_NONE
      })
      this.waves.push({ entity: ring, elapsed: WAVE_PERIOD_S - delay, fade: -1 })
    }
    engine.addSystem((dt) => {
      for (const wave of this.waves) this.roll(wave, dt)
    })
  }

  private roll(wave: Wave, dt: number): void {
    wave.elapsed += dt
    if (wave.elapsed >= WAVE_PERIOD_S) wave.elapsed -= WAVE_PERIOD_S
    const scale = wave.elapsed < WAVE_OUT_S
      ? WAVE_HIDDEN_SCALE + (WAVE_SHORE_SCALE - WAVE_HIDDEN_SCALE) * Math.sin(((wave.elapsed / WAVE_OUT_S) * Math.PI) / 2)
      : WAVE_SHORE_SCALE + (WAVE_HIDDEN_SCALE - WAVE_SHORE_SCALE) * ((wave.elapsed - WAVE_OUT_S) / WAVE_RETURN_S)
    const transform = Transform.getMutable(wave.entity)
    transform.scale.x = scale
    transform.scale.z = scale
    const fade = Math.min(FADE_STEPS, Math.floor((wave.elapsed / WAVE_PERIOD_S) * FADE_STEPS))
    if (fade === wave.fade) return
    wave.fade = fade
    const rim = Material.Texture.Common({ src: this.rim, wrapMode: TextureWrapMode.TWM_REPEAT })
    GltfNodeModifiers.createOrReplace(wave.entity, {
      modifiers: [{
        path: '',
        castShadows: false,
        material: {
          material: {
            $case: 'pbr',
            pbr: {
              albedoColor: Color4.White(),
              transparencyMode: MaterialTransparencyMode.MTM_ALPHA_TEST,
              texture: rim,
              alphaTest: fade / FADE_STEPS,
              emissiveColor: Color3.White(),
              emissiveTexture: rim,
              emissiveIntensity: 0
            }
          }
        }
      }]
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
