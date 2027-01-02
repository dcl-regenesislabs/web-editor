import { sampleAvatar } from './avatar-motion'
import { atmosphere, isAtmosphereLayer } from './atmosphere'
import { generateDistrict, strew, type Looks, type ScatterOptions } from './district'
import { architecture } from './district-architecture'
import { districtSurfaces, type DistrictLayer, type DistrictSurfaces } from '@dcl-editor/contract'
import { surfaceTime } from './surface-time'
import { supplySurfaceTangents } from './surface-tangents'
import { isCrafted, prepareCraft } from './craft'
import { simplifyGeneratedGlb } from './simplify-glb'
import { log } from '../log'
// The editor's only copy of three.js: builds the assistant's models and draws the catalog preview.
import * as THREE from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION } from 'three-bvh-csg'
import { HIGH_DETAIL_GLB_BYTES, modelByteLimit, modelVertexLimit, type ModelDetail, type ThreeReply, type ThreeRequest } from './protocol'
import { fitTextureBytes, fitTextures } from './texture-delivery'
import { scriptError } from './script-error'
import { runScript } from './run-script'
import { observeDesign } from './design-inputs'
import { makeCourse } from '../../../kit/runtime-modules/pure/course'
import { lockDown, refusedSyntax } from './sandbox'
import { isLibraryName, LIBRARY, libraryMaterialName, metresPerTile, surface, type LibraryName, type MaterialMap } from './materials'
import { libraryProjection, externalizeLibraryImages, grainUVs } from './library-glb'
import { expandVectorTracks } from './vector-tracks'
import { geometryAudit, supplyMissingUVs } from './geometry-audit'
import { keepUVs, lathe, rock, seededRandom, tube } from './model-geometry'
import { foliage, leafMaterial, leavesFor, scatteredTreeSize, tree, treeKind, type TreeOptions } from './model-nature'
import { terrainTheme, type TerrainColor } from './terrain-themes'
import { terrain, type TerrainOptions } from './model-terrain'
import { palette } from './model-palette'
import { offlineLoader, renderModelPreview } from './model-preview'
import { modelStudio } from './model-studio'
import { modelCanvas, mergeParts, mergeStatic, packPaint, partNamer, singleSided, stripVertexColors, toSceneAxes } from './build-passes'

// white at the shore, broken into streaks and fading out to sea
function foamMaterial(): THREE.MeshBasicMaterial {
  const canvas = new OffscreenCanvas(64, 32)
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('No 2D canvas for the surf.')
  const image = ctx.createImageData(64, 32)
  const random = seededRandom(5)
  const streak = Array.from({ length: 64 }, () => 0.55 + random() * 0.45)
  for (let y = 0; y < 32; y++) for (let x = 0; x < 64; x++) {
    const out = y / 31
    const lace = 0.5 + 0.5 * Math.sin(x * 0.6 + Math.sin(y * 0.7) * 2)
    const alpha = Math.max(0, (1 - out) ** 1.6 * streak[x] * (0.65 + 0.35 * lace))
    image.data.set([255, 255, 255, Math.round(alpha * 235)], (y * 64 + x) * 4)
  }
  ctx.putImageData(image, 0, 0)
  const texture = new THREE.CanvasTexture(canvas)
  texture.wrapS = THREE.RepeatWrapping
  texture.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false })
}

// opaque at the bottom and clear at the top, so the ring fades into the sky
function hazeMaterial(color: string): THREE.MeshBasicMaterial {
  const canvas = new OffscreenCanvas(4, 64)
  const ctx = canvas.getContext('2d')
  if (ctx === null) throw new Error('No 2D canvas for the horizon haze.')
  const c = new THREE.Color(color)
  const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`
  const fade = ctx.createLinearGradient(0, 0, 0, 64)
  fade.addColorStop(0, `rgba(${rgb},0)`)
  fade.addColorStop(0.55, `rgba(${rgb},0.55)`)
  fade.addColorStop(1, `rgba(${rgb},0.97)`)
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 4, 64)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false })
}

type Axis = 'x' | 'y' | 'z'
const STEPS = 24

// a node's tracks address it by name, so every animated node gets one
let namer = partNamer('Model')
const named = (node: THREE.Object3D): string => namer.name(node)

// one turn of a periodic motion, sampled so it loops without a seam
function sampled(seconds: number, at: (phase: number) => number[]): { times: number[]; values: number[] } {
  const times: number[] = []
  const values: number[] = []
  for (let i = 0; i <= STEPS; i++) {
    times.push((seconds * i) / STEPS)
    values.push(...at((i / STEPS) * Math.PI * 2))
  }
  return { times, values }
}

function turned(node: THREE.Object3D, axis: Axis, angle: (phase: number) => number, seconds: number): THREE.KeyframeTrack {
  const base = node.quaternion.clone()
  const unit = new THREE.Vector3(axis === 'x' ? 1 : 0, axis === 'y' ? 1 : 0, axis === 'z' ? 1 : 0)
  const { times, values } = sampled(seconds, (phase) => base.clone().multiply(new THREE.Quaternion().setFromAxisAngle(unit, angle(phase))).toArray())
  return new THREE.QuaternionKeyframeTrack(`${named(node)}.quaternion`, times, values)
}

// The real images never enter the worker: each map is a one-pixel stand-in that leaves the GLB as
// a pointer to the shared file (externalizeLibraryImages).
const standIns = new Map<string, THREE.CanvasTexture>()
function standIn(name: LibraryName, map: MaterialMap): THREE.CanvasTexture {
  let texture = standIns.get(`${name}/${map}`)
  if (texture === undefined) {
    texture = new THREE.CanvasTexture(new OffscreenCanvas(1, 1))
    if (map === 'color') texture.colorSpace = THREE.SRGBColorSpace
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    standIns.set(`${name}/${map}`, texture)
  }
  return texture
}

// one material per name and settings, so a material used on many parts counts once against the budget
const libraryMaterials = new Map<string, THREE.MeshStandardMaterial>()
function libraryMaterial(name: unknown, o: { color?: THREE.ColorRepresentation; roughness?: number; metalness?: number; relief?: boolean; finish?: boolean } = {}): THREE.MeshStandardMaterial {
  if (!isLibraryName(name)) throw new Error(`addons.material takes one of ${LIBRARY.join(', ')}`)
  // to the hundredth, so the name built from the settings tells every material apart
  const finish = o.finish !== false
  const roughness = Math.round((o.roughness ?? (finish ? 1 : surface(name).roughness)) * 100) / 100
  const metalness = Math.round((o.metalness ?? (finish ? 1 : surface(name).metalness)) * 100) / 100
  const relief = o.relief !== false
  const settings = { color: new THREE.Color(o.color ?? 0xffffff).getHexString(), roughness, metalness, relief, finish }
  const key = libraryMaterialName(name, settings)
  const known = libraryMaterials.get(key)
  if (known !== undefined) return known
  // relief is the normal map: a second texture, worth it on what players see up close
  const material = new THREE.MeshStandardMaterial({
    map: standIn(name, 'color'), ...(relief ? { normalMap: standIn(name, 'normal') } : {}),
    ...(finish ? { roughnessMap: standIn(name, 'finish'), metalnessMap: standIn(name, 'finish') } : {}),
    color: o.color ?? 0xffffff, roughness, metalness
  })
  material.userData.library = name
  material.name = key
  libraryMaterials.set(key, material)
  return material
}

const libraryOf = (node: THREE.Mesh): LibraryName | undefined =>
  [node.material].flat().map((material) => material.userData.library).find(isLibraryName)

// what a script reports back with addons.note, such as ground heights to copy into game code
const notes: string[] = []
const MAX_NOTES = 20

function text(value: unknown): string {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

function note(...values: unknown[]): void {
  if (notes.length < MAX_NOTES) notes.push(values.map(text).join(' ').slice(0, 600))
}

let ground: DistrictSurfaces | undefined
let hasTerrain = false

const addons = {
  note, makeCourse,
  architecture: (input: unknown) => architecture(input, libraryMaterial),
  district: (root: THREE.Group, clips: unknown[], input: unknown, layer: DistrictLayer, looks?: Looks): ReturnType<typeof generateDistrict> =>
    generateDistrict(root, clips, input, layer, addons.terrain, libraryMaterial, looks, custom => { ground = districtSurfaces(custom) }),
  atmosphere,
  // a shared tiling material: its texture is one file for every model, laid at one tile per metre
  palette,
  tube, lathe, rock, foliage, leafMaterial, keepUVs, grainUVs, random: seededRandom,
  tree: (options: Partial<TreeOptions> = {}) => tree({
    ...options, trunkMaterial: options.trunkMaterial ?? libraryMaterial('bark'),
    leafMaterial: options.leafMaterial ?? leavesFor(treeKind(options.kind))
  }),
  terrain: (options: TerrainOptions & { theme?: string; ground?: string; rock?: string; path?: string; shore?: string; colors?: Partial<Record<TerrainColor, string>>; materials?: Looks }) => {
    hasTerrain = true
    const theme = terrainTheme(options.theme)
    const colors = { ...theme?.colors, ...options.colors }
    const edge = options.edge ?? theme?.edge
    const kind = treeKind(options.tree ?? theme?.tree)
    const [wide, tall] = scatteredTreeSize(kind)
    let trunk: THREE.Material | undefined
    const canopyWidth = kind === 'broadleaf' && options.grove ? 1.27 : wide
    let leaves: THREE.Material | undefined
    return terrain({ ...options, edge, style: options.style ?? theme?.style }, {
      ground: options.materials?.ground ?? libraryMaterial(options.ground ?? theme?.ground ?? 'grass', { color: colors.ground }),
      rock: options.materials?.rock ?? libraryMaterial(options.rock ?? theme?.rock ?? 'rock', { color: colors.rock }),
      path: options.materials?.path ?? libraryMaterial(options.path ?? theme?.path ?? 'gravel', { color: colors.path }),
      shore: options.materials?.shore ?? libraryMaterial(options.shore ?? theme?.shore ?? 'sand', { color: colors.shore }),
      water: new THREE.MeshStandardMaterial({ color: colors.water ?? (edge === 'sea' ? '#1f8fa6' : '#2f5f6b'), roughness: 0.08, metalness: 0, transparent: true, opacity: 0.8 }),
      lava: new THREE.MeshStandardMaterial({ color: '#ff5a1f', emissive: colors.lava ?? '#ff4a10', emissiveIntensity: 2.5 }),
      foam: foamMaterial(),
      haze: hazeMaterial(colors.horizon ?? (edge === 'sea' ? '#cfe6ee' : '#d9d4c8')),
      tree: (o) => {
        trunk ??= libraryMaterial('bark', { color: theme?.bark })
        leaves ??= kind === 'broadleaf' ? leafMaterial(theme?.leaves, 'sprig') : leavesFor(kind, theme?.leaves)
        const variant = tree({
          ...o, kind, width: o.width * canopyWidth, height: o.height * tall, trunkMaterial: trunk, leafMaterial: leaves
        })
        mergeStatic(variant, [], 2)
        return variant
      }
    })
  },
  RoundedBoxGeometry, mergeGeometries: mergeParts, mergeVertices,
  Brush, Evaluator, ADDITION, SUBTRACTION, INTERSECTION,
  // tracks for an AnimationClip; a part moves around its own origin, so put it in a group at the pivot
  spin: (node: THREE.Object3D, o: { axis?: Axis; seconds?: number } = {}) => turned(node, o.axis ?? 'y', (p) => p, o.seconds ?? 4),
  swing: (node: THREE.Object3D, o: { axis?: Axis; degrees?: number; seconds?: number } = {}) =>
    turned(node, o.axis ?? 'z', (p) => THREE.MathUtils.degToRad(o.degrees ?? 20) * Math.sin(p), o.seconds ?? 1),
  bob: (node: THREE.Object3D, o: { height?: number; seconds?: number } = {}) => {
    const start = node.position.clone()
    const { times, values } = sampled(o.seconds ?? 2, (p) => [start.x, start.y + (o.height ?? 0.1) * Math.sin(p), start.z])
    return new THREE.VectorKeyframeTrack(`${named(node)}.position`, times, values)
  }
}

// the page talks to this worker over a port it hands in first: the worker runs in a sandboxed frame
let port: MessagePort | null = null
const reply = (message: ThreeReply, transfer: Transferable[] = []): void => port?.postMessage(message, transfer)

// every geometry three makes, cut shapes included, goes through setAttribute: stopping there ends a
// runaway script long before it can exhaust memory, well above anything the model budget allows
function capGeometry(detail?: ModelDetail): void {
  const maxVertices = modelVertexLimit(detail)
  let vertices = 0
  const setAttribute = THREE.BufferGeometry.prototype.setAttribute
  THREE.BufferGeometry.prototype.setAttribute = function (this: THREE.BufferGeometry, name, attribute) {
    if (name === 'position') {
      vertices += attribute.count
      if (vertices > maxVertices) throw new Error(`the script made over ${maxVertices.toLocaleString('en')} vertices; build less detail`)
    }
    return setAttribute.call(this, name, attribute)
  }
}

async function build({ code, name: model, surface, detail, avatar, loop, sceneDesign }: Extract<ThreeRequest, { kind: 'build' }>): Promise<void> {
  // a build worker runs one script and is thrown away, so it is locked for good
  const now = performance.now.bind(performance)
  const started = now()
  const previous = surfaceTime()
  lockDown(self)
  const refused = refusedSyntax(code)
  if (refused !== null) throw new Error(refused)
  if (avatar) {
    const pose = sampleAvatar(code, avatar, loop)
    reply({ kind: 'posed', ...pose }, [pose.samples.buffer])
    return
  }
  capGeometry(detail)
  namer = partNamer(model)
  const root = new THREE.Group()
  const clips: unknown[] = []
  const inputs = observeDesign(sceneDesign)
  const canvas = modelCanvas(detail)
  const scatter = (parent: THREE.Group, variants: THREE.Object3D[], input: unknown, options?: ScatterOptions) =>
    strew(parent, variants, input, options, detail)
  const material = detail === 'compact'
    ? (name: unknown, options: Parameters<typeof libraryMaterial>[1] = {}) => libraryMaterial(name, {
        relief: false, finish: options.metalness !== undefined || options.roughness !== undefined, ...options
      })
    : libraryMaterial
  runScript(code, { ...addons, material, strew: scatter, sceneDesign: inputs.design, canvas: canvas.create }, root, clips, detail)
  canvas.finish()
  const animations = clips.filter((clip): clip is THREE.AnimationClip => clip instanceof THREE.AnimationClip)
  root.updateMatrixWorld(true)
  expandVectorTracks(root, animations)
  toSceneAxes(root, animations)
  const warnings = stripVertexColors(root)
  singleSided(root)
  const project = libraryProjection()
  let surrounds = false
  const compact = detail === 'compact' || detail === 'repeat'
  const simplify = detail !== 'high' && (isCrafted(root) || compact) && !hasTerrain && !ground
  let trs = true
  root.traverse((node) => {
    if (!node.matrixAutoUpdate) trs = false
    if (!(node instanceof THREE.Mesh)) return
    if (isAtmosphereLayer(node)) surrounds = true
    const name = libraryOf(node)
    if (name !== undefined) node.geometry = project(node.geometry, node.matrixWorld, metresPerTile(name))
  })
  warnings.push(...supplyMissingUVs(root))
  warnings.push(...geometryAudit(root, animations, surface))
  packPaint(root, animations, detail)
  const output = prepareCraft(root, animations, detail)
  mergeStatic(root, animations)
  supplySurfaceTangents(output, detail)
  namer.nameAll(output)
  const surfaces = surfaceTime() - previous
  const ready = now()
  // The DCL validator misreads translation in a glTF matrix. Keep matrices explicitly authored by the script.
  const exported = await new GLTFExporter().parseAsync(output, { binary: true, animations, trs })
  if (!(exported instanceof ArrayBuffer)) throw new Error('the exporter returned no binary')
  const { glb: source, used } = externalizeLibraryImages(exported)
  let glb = source
  if (simplify && !surrounds && source.byteLength <= HIGH_DETAIL_GLB_BYTES) {
    try {
      const { bytes } = await simplifyGeneratedGlb(new Uint8Array(source), compact ? detail : 'craft')
      if (bytes.buffer instanceof ArrayBuffer && bytes.byteLength < source.byteLength) glb = bytes.buffer
    } catch (error) {
      log.warn('Kept the original model geometry', error)
    }
  }
  if (detail === 'compact' && !ground && !hasTerrain && !surrounds) {
    try {
      glb = (await fitTextures(new Uint8Array(glb), undefined, detail)).buffer
    } catch (error) {
      log.warn('Kept the original background textures', error)
    }
  }
  if (detail !== 'high' && glb.byteLength > modelByteLimit()) {
    const fitted = await fitTextureBytes(new Uint8Array(glb), modelByteLimit())
    if (fitted.byteLength < glb.byteLength) {
      notes.push('Reduced embedded texture resolution to fit the model file size limit.')
      glb = fitted.buffer
    }
  }
  const times = { geometry: Math.max(0, Math.round(ready - started - surfaces)), surfaces: Math.round(surfaces), glb: Math.round(now() - ready) }
  reply({ kind: 'built', glb, times, atmosphere: surrounds, surfaces: ground, clips: animations.map((clip) => clip.name), library: used, warnings, notes,
    designInputs: [...inputs.keys] }, [glb])
}

function externalUris(glb: ArrayBuffer, given: Record<string, ArrayBuffer>): boolean {
  const bytes = new Uint8Array(glb)
  const view = new DataView(glb)
  const text = bytes.length >= 20 && view.getUint32(0, true) === 0x46546c67
    ? new TextDecoder().decode(bytes.subarray(20, 20 + view.getUint32(12, true)))
    : new TextDecoder().decode(bytes)
  const json: unknown = JSON.parse(text)
  const uris = (key: string): unknown[] => {
    const rows: unknown = typeof json === 'object' && json !== null ? Reflect.get(json, key) : undefined
    return Array.isArray(rows) ? rows.map((row: unknown) => (typeof row === 'object' && row !== null ? Reflect.get(row, 'uri') : undefined)) : []
  }
  return [...uris('buffers'), ...uris('images')].some((uri) => typeof uri === 'string' && !uri.startsWith('data:') && !Object.prototype.hasOwnProperty.call(given, uri))
}

let view: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera; target: THREE.Vector3; yaw: number; pitch: number; distance: number } | null = null
// a model's animation plays in the preview, first clip first; drawing then runs every frame
let motion: { mixer: THREE.AnimationMixer; clips: THREE.AnimationClip[] } | null = null

function play(name: string): void {
  if (motion === null) return
  const clip = motion.clips.find((c) => c.name === name)
  if (clip === undefined) return
  motion.mixer.stopAllAction()
  motion.mixer.clipAction(clip).play()
}

function animate(): void {
  const clock = new THREE.Clock()
  const frame = (): void => {
    motion?.mixer.update(clock.getDelta())
    draw()
    setTimeout(frame, 16)
  }
  frame()
}

function draw(): void {
  if (view === null) return
  const { camera, target, yaw, pitch, distance } = view
  camera.position.set(
    target.x + distance * Math.cos(pitch) * Math.sin(yaw),
    target.y + distance * Math.sin(pitch),
    target.z + distance * Math.cos(pitch) * Math.cos(yaw)
  )
  camera.lookAt(target)
  view.renderer.render(view.scene, camera)
}

function show(request: Extract<ThreeRequest, { kind: 'view' }>): void {
  // a preview fetches nothing: a model naming outside files would make the editor's origin request them
  const given = request.files ?? {}
  if (externalUris(request.bytes, given)) throw new Error('the model refers to files outside it')
  const renderer = new THREE.WebGLRenderer({ canvas: request.canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(request.dpr)
  renderer.setSize(request.width, request.height, false)
  const scene = new THREE.Scene()
  modelStudio(renderer, scene)
  const camera = new THREE.PerspectiveCamera(40, request.width / request.height, 0.01, 2000)
  offlineLoader(given).loader.parse(request.bytes, '', (gltf) => {
    // Decentraland never draws *_collider meshes; they would wrap the model in a dark shell
    const colliders: THREE.Object3D[] = []
    gltf.scene.traverse((node) => { if (/_collider$/i.test(node.name)) colliders.push(node) })
    for (const node of colliders) node.removeFromParent()
    scene.add(gltf.scene)
    const box = new THREE.Box3().setFromObject(gltf.scene)
    const radius = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.1)
    view = { renderer, scene, camera, target: box.getCenter(new THREE.Vector3()), yaw: Math.PI / 4, pitch: 0.4, distance: radius * 2.6 }
    if (gltf.animations.length > 0) {
      motion = { mixer: new THREE.AnimationMixer(gltf.scene), clips: gltf.animations }
      play(gltf.animations[0].name)
      animate()
    } else draw()
    reply({ kind: 'shown' })
  }, (error) => reply({ kind: 'failed', error: error.message }))
}

function handle(event: MessageEvent<ThreeRequest>): void {
  const request = event.data
  try {
    if (!['build', 'view', 'preview', 'clip'].includes(request.kind) && view === null) return
    if ((request.kind === 'build' && mode !== 'build') || ((request.kind === 'view' || request.kind === 'preview') && mode !== 'view')) throw new Error(`a ${String(mode)} worker does not ${request.kind}`)
    if (request.kind === 'build') {
      build(request).catch((error: unknown) => reply({ kind: 'failed', error: scriptError(error, request.code) }))
    } else if (request.kind === 'view') {
      show(request)
    } else if (request.kind === 'preview') {
      if (externalUris(request.bytes, request.files)) throw new Error('The model refers to files outside it.')
      renderModelPreview(request.bytes, request.files).then((preview) => reply({ kind: 'previewed', preview }))
        .catch((error: unknown) => reply({ kind: 'failed', error: error instanceof Error ? error.message : String(error) }))
    } else if (request.kind === 'clip') {
      play(request.name)
    } else if (view !== null && request.kind === 'orbit') {
      view.yaw -= request.dx * 0.01
      view.pitch = Math.max(-1.4, Math.min(1.4, view.pitch + request.dy * 0.01))
      draw()
    } else if (view !== null && request.kind === 'zoom') {
      view.distance *= Math.exp(request.delta * 0.001)
      draw()
    } else if (view !== null && request.kind === 'resize') {
      view.renderer.setSize(request.width, request.height, false)
      view.camera.aspect = request.width / request.height
      view.camera.updateProjectionMatrix()
      draw()
    }
  } catch (error) {
    reply({ kind: 'failed', error: error instanceof Error ? error.message : String(error) })
  }
}

// fixed by the first message: a preview worker never builds, a build worker never previews
let mode: 'build' | 'view' | null = null

self.onmessage = (event: MessageEvent) => {
  if (port !== null || event.ports[0] === undefined || (event.data !== 'build' && event.data !== 'view')) return
  mode = event.data
  port = event.ports[0]
  port.onmessage = handle
  reply({ kind: 'ready' })
}
