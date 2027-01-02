import * as THREE from 'three'
import { craft } from './craft'
import type { Scan } from './craft-material'
import type { ModelDetail } from './protocol'

const names = Object.keys(craft(new THREE.Group(), [])) as (keyof ReturnType<typeof craft>)[]

export function runScript(code: string, addons: Record<string, unknown> & { material?: Scan }, root: THREE.Group, clips: unknown[], detail?: ModelDetail): void {
  const kitFor = (parent: THREE.Group, tracks: unknown[]) => craft(parent, tracks, detail, addons.material)
  // Helpers in the outer scope can be shadowed by a script's own names. Only using one opts the root into craft processing.
  let kit: ReturnType<typeof craft> | undefined
  const helpers = names.map(name => (...args: unknown[]) => Reflect.apply((kit ??= kitFor(root, clips))[name], undefined, args))
  const script = new Function(...names, 'return function(THREE, addons, root, clips) {\n' + code + '\n}')
  script(...helpers)(THREE, { ...addons, craft: kitFor }, root, clips)
}
