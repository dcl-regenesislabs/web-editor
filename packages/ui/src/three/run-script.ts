import * as THREE from 'three'
import { craft } from './craft'

const names = Object.keys(craft(new THREE.Group(), [])) as (keyof ReturnType<typeof craft>)[]

export function runScript(code: string, addons: Record<string, unknown>, root: THREE.Group, clips: unknown[]): void {
  // Helpers in the outer scope can be shadowed by a script's own names. Only using one opts the root into craft processing.
  let kit: ReturnType<typeof craft> | undefined
  const helpers = names.map(name => (...args: unknown[]) => Reflect.apply((kit ??= craft(root, clips))[name], undefined, args))
  const script = new Function(...names, 'return function(THREE, addons, root, clips) {\n' + code + '\n}')
  script(...helpers)(THREE, addons, root, clips)
}
