import * as T from 'three'

const hides = new WeakSet<T.Material>()
export function registerHide(material: T.MeshStandardMaterial) {
  hides.add(material)
  return material
}

function sheet(maps: T.Texture[], cols: number, rows: number, color: boolean) {
  const w = color ? 256 : 128,
    h = color ? 512 : 128
  const padX = w / 64,
    padY = h / 128
  const innerW = w - 2 * padX,
    innerH = h - 2 * padY
  const canvas = new OffscreenCanvas(w * cols, h * rows)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw Error('Atlas canvas unavailable')
  maps.forEach((map, index) => {
    const source: OffscreenCanvas = map.image
    const x = (index % cols) * w,
      y = Math.floor(index / cols) * h
    ctx.drawImage(source, x + padX, y + padY, innerW, innerH)
    for (const d of [0, 1]) {
      ctx.drawImage(source, d * (source.width - 1), 0, 1, source.height, x + d * (w - padX), y + padY, padX, innerH)
      ctx.drawImage(canvas, x, y + padY + d * (innerH - 1), w, 1, x, y + (h - padY) * d, w, padY)
    }
  })
  const texture = new T.CanvasTexture(canvas)
  texture.flipY = false
  if (color) texture.colorSpace = T.SRGBColorSpace
  return texture
}

export function packHides(root: T.Object3D) {
  const buckets = new Map<T.MeshStandardMaterial, T.Mesh[]>()
  root.traverse((n) => {
    if (!(n instanceof T.Mesh) || !hides.has(n.material)) return
    const m: T.MeshStandardMaterial = n.material
    if (
      !m.map ||
      !m.normalMap ||
      !m.roughnessMap ||
      m.color.getHex() !== 0xffffff ||
      m.roughness !== 0.91 ||
      m.transparent ||
      m.metalness !== 0 ||
      m.emissive.getHex() !== 0 ||
      m.opacity !== 1 ||
      m.side !== T.FrontSide
    )
      return
    const bucket = buckets.get(m) ?? []
    bucket.push(n)
    buckets.set(m, bucket)
  })
  const keys = [...buckets.keys()]
  for (let start = 0; start < keys.length; start += 8) {
    const tiles = keys.slice(start, start + 8)
    if (tiles.length < 2) break
    const cols = tiles.length > 2 ? 4 : 2,
      rows = Math.ceil(tiles.length / cols)
    const material = tiles[0].clone()
    material.map = sheet(
      tiles.map((t) => t.map!),
      cols,
      rows,
      true
    )
    material.normalMap = sheet(
      tiles.map((t) => t.normalMap!),
      cols,
      rows,
      false
    )
    material.aoMap =
      material.metalnessMap =
      material.roughnessMap =
        sheet(
          tiles.map((t) => t.roughnessMap!),
          cols,
          rows,
          false
        )
    tiles.forEach((tile, index) => {
      const copies = new Map<T.BufferGeometry, T.BufferGeometry>()
      for (const mesh of buckets.get(tile)!) {
        const source = mesh.geometry
        let geo = copies.get(source)
        if (!geo) {
          geo = source.clone()
          copies.set(source, geo)
          const uv = geo.getAttribute('uv')
          for (let i = 0; i < uv.count; i++)
            uv.setXY(
              i,
              ((index % cols) + (1 + 62 * uv.getX(i)) / 64) / cols,
              (Math.floor(index / cols) + (1 + 126 * uv.getY(i)) / 128) / rows
            )
        }
        mesh.material = material
        mesh.geometry = geo
      }
    })
  }
}
