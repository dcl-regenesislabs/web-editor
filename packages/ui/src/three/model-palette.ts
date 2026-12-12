import * as THREE from 'three'
import { checkCanvasSize } from './build-passes'
import { bounded, count } from './model-geometry'

export function palette(colors: readonly THREE.ColorRepresentation[], { roughness = 0.7, metalness = 0 } = {}) {
  if (!Array.isArray(colors) || colors.length === 0) throw new Error('addons.palette needs at least one color.')
  bounded(roughness, 'palette roughness', 0, 1)
  bounded(metalness, 'palette metalness', 0, 1)
  const size = colors.length
  const height = THREE.MathUtils.ceilPowerOfTwo(size)
  checkCanvasSize(1, height)
  const canvas = new OffscreenCanvas(1, height)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Palette textures need a 2D canvas.')
  for (const [index, color] of colors.entries()) {
    if (typeof color === 'number') count(color, 'palette hex color', 0, 0xffffff)
    // THREE.Color leaves its previous channels in place for an unknown color name.
    const tint = new THREE.Color(NaN, NaN, NaN).set(color)
    if (!Number.isFinite(tint.r + tint.g + tint.b)) throw new Error(`Invalid palette color at index ${index}.`)
    ctx.fillStyle = '#' + tint.getHexString()
    ctx.fillRect(0, index, 1, 1)
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.flipY = false
  map.minFilter = map.magFilter = THREE.NearestFilter
  map.generateMipmaps = false
  const material = new THREE.MeshStandardMaterial({ map, roughness, metalness })

  function swatch(geometry: THREE.BufferGeometry, index: number): THREE.BufferGeometry {
    count(index, 'palette swatch index', 0, size - 1)
    const position = geometry.getAttribute('position')
    if (!position) throw new Error('palette.swatch needs geometry with positions.')
    // Rows keep their color through the scene-axis conversion, which reverses U.
    const uv = new Float32Array(position.count * 2)
    const v = (index + 0.5) / height
    for (let i = 0; i < uv.length; i += 2) {
      uv[i] = 0.5
      uv[i + 1] = v
    }
    return geometry.clone().setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  }
  return { material, swatch }
}
