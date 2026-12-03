import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

export function modelStudio(renderer: THREE.WebGLRenderer, scene: THREE.Scene): () => void {
  const room = new RoomEnvironment()
  const generator = new THREE.PMREMGenerator(renderer)
  const environment = generator.fromScene(room)
  room.dispose()
  generator.dispose()
  scene.environment = environment.texture
  scene.environmentIntensity = 0.8
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  scene.add(new THREE.HemisphereLight(0xffffff, 0x697579, 0.6))
  const key = new THREE.DirectionalLight(0xfff0df, 2.2)
  key.position.set(3, 5, 4)
  scene.add(key)
  const rim = new THREE.DirectionalLight(0xe1ecff, 0.8)
  rim.position.set(-4, 2, -3)
  scene.add(rim)
  return () => environment.dispose()
}
