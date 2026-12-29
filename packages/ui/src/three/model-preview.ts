import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { varies } from './geometry-audit'
import { modelStudio } from './model-studio'

import type { ModelPreview } from '@dcl-editor/contract'

const TILE = 384
const POSE_TILE = 240
const POSE_TIMES = [0.15, 0.5, 0.98]

function frame(camera: THREE.PerspectiveCamera, bounds: THREE.Box3, yaw: number, elevation: number): void {
  const center = bounds.getCenter(new THREE.Vector3())
  const radius = Math.max(bounds.getSize(new THREE.Vector3()).length() / 2, 0.01)
  const offset = new THREE.Vector3().setFromSphericalCoords(
    radius * 3.3,
    THREE.MathUtils.degToRad(90 - elevation),
    THREE.MathUtils.degToRad(yaw)
  )
  camera.near = radius / 100
  camera.far = radius * 20
  camera.updateProjectionMatrix()
  camera.position.copy(center).add(offset)
  camera.lookAt(center)
}

function drawPoses(
  ctx: OffscreenCanvasRenderingContext2D,
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  model: THREE.Object3D,
  camera: THREE.PerspectiveCamera,
  clips: THREE.AnimationClip[],
  canvas: OffscreenCanvas
): void {
  const mixer = new THREE.AnimationMixer(model)
  const stride = clips.length === 1 ? TILE : (4 * TILE) / (2 * POSE_TIMES.length)
  function sample(visit: (clip: THREE.AnimationClip, fraction: number, index: number) => void) {
    let index = 0
    for (const clip of clips) {
      const action = mixer.clipAction(clip).reset().play()
      for (const fraction of POSE_TIMES) {
        mixer.setTime(clip.duration * fraction)
        visit(clip, fraction, index++)
      }
      action.stop()
    }
  }
  try {
    const bounds = new THREE.Box3()
    sample(() => {
      model.updateWorldMatrix(true, true)
      model.traverse((node) => {
        if (node instanceof THREE.SkinnedMesh) node.computeBoundingBox()
      })
      bounds.expandByObject(model)
    })
    frame(camera, bounds, 225, 17)
    ctx.fillStyle = '#d6d9dc'
    ctx.fillRect(0, TILE, 4 * TILE, POSE_TILE + 24)
    ctx.fillStyle = '#272a30'
    ctx.font = '16px sans-serif'
    ctx.textAlign = 'center'
    sample((clip, fraction, i) => {
      renderer.render(scene, camera)
      const middle = (i + 0.5) * stride
      ctx.drawImage(canvas, middle - POSE_TILE / 2, TILE, POSE_TILE, POSE_TILE)
      ctx.fillText(
        `${clip.name || 'Animation'} · ${Math.round(100 * fraction)}%`,
        middle,
        TILE + POSE_TILE + 17,
        stride - 12
      )
    })
  } finally {
    mixer.stopAllAction()
    mixer.uncacheRoot(model)
  }
}

/** Loads only the files given and what the model embeds: the loader reads a model in ways a check of its JSON can miss. */
export function offlineLoader(files: Record<string, ArrayBuffer>): { loader: GLTFLoader; release: () => void } {
  const blobs = new Map(Object.entries(files).map(([uri, data]) => [uri, URL.createObjectURL(new Blob([data]))]))
  const manager = new THREE.LoadingManager()
  manager.setURLModifier((url) => {
    const given = blobs.get(url) ?? url
    if (!/^(?:blob|data):/i.test(given)) throw new Error('The model refers to files outside it.')
    return given
  })
  return { loader: new GLTFLoader(manager), release: () => blobs.forEach((blob) => URL.revokeObjectURL(blob)) }
}

// A studio contact sheet checks the exported asset; the scene's lighting still needs an in-world view.
export async function renderModelPreview(
  bytes: ArrayBuffer,
  files: Record<string, ArrayBuffer>
): Promise<ModelPreview> {
  const { loader, release } = offlineLoader(files)
  const scene = new THREE.Scene()
  const meshes: THREE.Mesh[] = []
  const canvas = new OffscreenCanvas(TILE, TILE)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  let disposeStudio: (() => void) | undefined
  try {
    renderer.setSize(TILE, TILE, false)
    disposeStudio = modelStudio(renderer, scene)
    scene.background = new THREE.Color('#d6d9dc')
    const { scene: model, animations } = await loader.parseAsync(bytes, '')
    const hidden: THREE.Object3D[] = []
    model.traverse((node) => {
      if (node instanceof THREE.Mesh) meshes.push(node)
      if (/_collider$/i.test(node.name)) hidden.push(node)
    })
    for (const node of hidden) node.removeFromParent()
    scene.add(model)
    const bounds = new THREE.Box3().setFromObject(model)
    if (bounds.isEmpty()) throw new Error('The model has no visible geometry to preview.')
    const clips = animations.filter(
      (clip) => clip.duration > 0 && Number.isFinite(clip.duration) && clip.tracks.length > 0
    )
    const active = clips.filter((clip) => clip.tracks.some(varies))
    const poses = active.length ? active : clips.slice(0, 1)
    if (poses.length > 2) {
      const rest = (clip: THREE.AnimationClip) => /^(idle|rest|sleep|bind[ _.-]?pose)(?:[ _.0-9-]|$)/i.test(clip.name)
      poses.sort((a, b) => Number(rest(a)) - Number(rest(b)) || b.tracks.length - a.tracks.length)
      poses.length = 2
    }
    const camera = new THREE.PerspectiveCamera(38, 1)
    const width = 4 * TILE
    const height = poses.length ? TILE + POSE_TILE + 24 : TILE
    const sheet = new OffscreenCanvas(width, height)
    const ctx = sheet.getContext('2d')
    if (ctx === null) throw new Error('The model preview could not be drawn.')
    const angles = [
      [45, 17],
      [-45, 55],
      [225, 17]
    ] as const
    for (const [i, [yaw, elevation]] of angles.entries()) {
      frame(camera, bounds, yaw, elevation)
      renderer.render(scene, camera)
      ctx.drawImage(canvas, i * TILE, 0)
    }
    // Keep a face-on detail crop alongside the full silhouettes and fixed-scale poses.
    const focal = bounds.clone()
    const size = bounds.getSize(new THREE.Vector3())
    focal.translate(new THREE.Vector3(0, 0.15 * size.y, 0))
    frame(camera, focal, 180, 7)
    camera.zoom = 1.85
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
    ctx.drawImage(canvas, TILE * 3, 0)
    camera.zoom = 1
    if (poses.length) drawPoses(ctx, renderer, scene, model, camera, poses, canvas)
    if (poses.length === 1) {
      frame(camera, bounds, 90, 3)
      renderer.render(scene, camera)
      ctx.drawImage(canvas, TILE * 3 + (TILE - POSE_TILE) / 2, TILE, POSE_TILE, POSE_TILE)
    }
    const jpeg = await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.85 })
    const image = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = () => reject(new Error('The model preview could not be encoded.'))
      reader.readAsDataURL(jpeg)
    })
    return { mimeType: 'image/jpeg', image, width, height }
  } finally {
    for (const node of meshes) {
      node.geometry.dispose()
      for (const material of [node.material].flat()) {
        for (const value of Object.values(material)) if (value instanceof THREE.Texture) value.dispose()
        material.dispose()
      }
    }
    disposeStudio?.()
    renderer.dispose()
    release()
  }
}
