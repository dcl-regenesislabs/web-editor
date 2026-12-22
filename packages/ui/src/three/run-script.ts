import * as THREE from 'three'
import { craft } from './craft'

/** Runs a model script. One that uses the toolkit without unpacking addons.craft runs again with it in scope. */
export function runScript(code: string, addons: Record<string, unknown>, root: THREE.Group, clips: unknown[], restart: () => void): void {
  try {
    new Function('THREE', 'addons', 'root', 'clips', code)(THREE, addons, root, clips)
  } catch (error) {
    // Safari words it differently
    const missing = error instanceof ReferenceError ? /^(?:Can't find variable: )?(\w+)(?: is not defined|$)/.exec(error.message)?.[1] : undefined
    if (missing === undefined) throw error
    root.clear()
    clips.length = 0
    restart()
    const kit: Record<string, unknown> = craft(root, clips)
    if (!Object.keys(kit).includes(missing)) throw error
    // the block lets the script's own declarations shadow the kit's names
    new Function('THREE', 'addons', 'root', 'clips', ...Object.keys(kit), `{${code}\n}`)(THREE, addons, root, clips, ...Object.values(kit))
  }
}
