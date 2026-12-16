import { inspectModel } from '@ui/model-info'
import { ASSET_PATH_TOKEN, COMPOSITE_NAME, SINGLE_ENTITY_ID } from '@ui/prefabs/format'

export interface PrefabRecipe { model: string; style: string }
interface Output { bytes: Uint8Array; clips: string[] }
export type ModelBuilder = (recipe: PrefabRecipe, seed: number) => Promise<Output>

export function prefabModelBuilder(source: () => Promise<string>): ModelBuilder {
  return async (recipe, seed) => {
    const url = URL.createObjectURL(new Blob([await source()], { type: 'text/javascript' }))
    let worker: Worker | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const active = new Worker(url)
      worker = active
      return await new Promise<Output>((resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Prefab model generation timed out.')), 60000)
        active.onerror = e => reject(new Error(e.message))
        active.onmessage = ({ data }) => {
          try {
            if (data.error) throw new Error(data.error)
            const info = inspectModel(data.bytes)
            if (!info.triangles || info.externalResources.length || info.clipDetails.some(clip => !clip.tracks || !clip.keyframes))
              throw new Error('Incomplete generated prefab model.')
            resolve({ bytes: data.bytes, clips: info.animations })
          } catch (error) {
            reject(error)
          }
        }
        active.postMessage({ ...recipe, seed })
      })
    } finally {
      clearTimeout(timer)
      worker?.terminate()
      URL.revokeObjectURL(url)
    }
  }
}

export async function generatePrefab(data: string, recipe: PrefabRecipe, projectId: string, build?: ModelBuilder) {
  if (!build) throw new Error('This editor cannot generate prefab models.')
  let seed = 0
  for (const c of projectId) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0
  const { bytes, clips } = await build(recipe, seed)
  const component = (name: string, json: object) => ({ name, data: { [SINGLE_ENTITY_ID]: { json } } })
  const components = [
    component(COMPOSITE_NAME, { value: JSON.parse(data).name }),
    component('core::GltfContainer', {
      src: ASSET_PATH_TOKEN + '/model.glb', visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0
    })
  ]
  if (clips.length > 0) {
    components.push(component('core::Animator', {
      states: clips.map(clip => ({ clip, playing: true, loop: true, weight: 1, speed: 1, shouldReset: false }))
    }))
  }
  const encoder = new TextEncoder()
  return new Map([
    ['model.glb', bytes],
    ['composite.json', encoder.encode(JSON.stringify({ version: 1, components }))],
    ['data.json', encoder.encode(data)]
  ])
}
