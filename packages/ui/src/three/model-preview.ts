import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { modelStudio } from './model-studio'

import type { ModelPreview } from '@dcl-editor/contract'

// A studio contact sheet checks the exported asset; the scene's lighting still needs an in-world view.
export async function renderModelPreview(bytes: ArrayBuffer, files: Record<string, ArrayBuffer>): Promise<ModelPreview> {
  const blobs = new Map(Object.entries(files).map(([uri, data]) => [uri, URL.createObjectURL(new Blob([data]))]))
  const manager = new THREE.LoadingManager()
  manager.setURLModifier((url) => blobs.get(url) ?? url)
  const scene = new THREE.Scene()
  const meshes: THREE.Mesh[] = []
  const canvas = new OffscreenCanvas(384, 384)
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
  let disposeStudio: (() => void) | undefined
  try {
    renderer.setSize(384, 384, false)
    disposeStudio = modelStudio(renderer, scene)
    scene.background = new THREE.Color('#d6d9dc')
    const { scene: model } = await new GLTFLoader(manager).parseAsync(bytes, '')
    const hidden: THREE.Object3D[] = []
    model.traverse((node) => {
      if (node instanceof THREE.Mesh) meshes.push(node)
      if (/_collider$/i.test(node.name)) hidden.push(node)
    })
    for (const node of hidden) node.removeFromParent()
    scene.add(model)
    const bounds = new THREE.Box3().setFromObject(model)
    if (bounds.isEmpty()) throw new Error('The model has no visible geometry to preview.')
    const center = bounds.getCenter(new THREE.Vector3())
    const radius = Math.max(bounds.getSize(new THREE.Vector3()).length() / 2, 0.01)
    const camera = new THREE.PerspectiveCamera(38, 1, radius / 100, radius * 20)
    const sheet = new OffscreenCanvas(1152, 384)
    const ctx = sheet.getContext('2d')
    if (ctx === null) throw new Error('The model preview could not be drawn.')
    const angles = [[45, 17], [-45, 55], [225, 17]] as const
    for (const [i, [yaw, elevation]] of angles.entries()) {
      const offset = new THREE.Vector3().setFromSphericalCoords(radius * 3.3, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(yaw))
      camera.position.copy(center).add(offset)
      camera.lookAt(center)
      renderer.render(scene, camera)
      ctx.drawImage(canvas, i * 384, 0)
    }
    const jpeg = await sheet.convertToBlob({ type: 'image/jpeg', quality: 0.85 })
    const image = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = () => reject(new Error('The model preview could not be encoded.'))
      reader.readAsDataURL(jpeg)
    })
    return { mimeType: 'image/jpeg', image, width: 1152, height: 384 }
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
    for (const blob of blobs.values()) URL.revokeObjectURL(blob)
  }
}
