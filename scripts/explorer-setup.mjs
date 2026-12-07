// What an explorer checkout needs before `npm run dev` can run the editor in it, checked up front:
// without them the page does not fail, it retries ("scene runtime failed to load") or the player
// cannot move, and nothing on screen says why.
import fs from 'node:fs'
import path from 'node:path'

const SETUP = 'see docs/WEB-EDITOR.md "Develop locally"'
const LFS_POINTER = 'version https://git-lfs'

// The engine folders the explorer's own JS loads (pkg, pkg-scene, pkg-guest, …), read from that JS,
// so a checkout asks for exactly the folders its engine build has.
function engineFolders(engine) {
  const wanted = new Set(['pkg'])
  for (const file of fs.readdirSync(engine)) {
    if (!file.endsWith('.js')) continue
    for (const [, folder] of fs.readFileSync(path.join(engine, file), 'utf8').matchAll(/new URL\(["']\.\/(pkg[\w-]*)\//g)) wanted.add(folder)
  }
  return [...wanted].sort()
}

function startsWith(file, prefix) {
  const fd = fs.openSync(file, 'r')
  try {
    const head = Buffer.alloc(prefix.length)
    return fs.readSync(fd, head, 0, prefix.length, 0) === prefix.length && head.toString('utf8') === prefix
  } finally {
    fs.closeSync(fd)
  }
}

function filesUnder(dir) {
  if (!fs.existsSync(dir)) return []
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(path.join(dir, entry.name)) : [path.join(dir, entry.name)])
}

// `explorer` is dcl-one's rendering/bevy-explorer/source. Errors stop the stack; warnings do not.
export function explorerSetupProblems(explorer) {
  const errors = []
  const warnings = []
  const engine = path.join(explorer, 'deploy', 'web', 'engine')
  if (!fs.existsSync(path.join(engine, 'pkg'))) {
    errors.push(`The explorer has no engine build in ${engine}; ${SETUP}.`)
    return { errors, warnings }
  }
  const missing = engineFolders(engine).filter((folder) => !fs.existsSync(path.join(engine, folder)))
  if (missing.length > 0) {
    errors.push(`The engine build in ${engine} lacks ${missing.join(', ')}: copy every pkg* folder of the published engine; ${SETUP}.`)
  }
  const scenes = [path.join(explorer, 'react-web'), path.join(explorer, 'react-web', 'bridge-scene'), path.join(explorer, 'movement-scene')]
  for (const dir of scenes) {
    if (fs.existsSync(path.join(dir, 'package.json')) && !fs.existsSync(path.join(dir, 'node_modules'))) {
      errors.push(`${dir} has no node_modules: run pnpm install there; ${SETUP}.`)
    }
  }
  const movement = path.join(explorer, 'movement-scene')
  const pointers = filesUnder(path.join(movement, 'assets')).filter((file) => /\.(glb|png|wav|mp3)$/i.test(file) && startsWith(file, LFS_POINTER))
  if (pointers.length > 0) {
    warnings.push(`${pointers.length} file(s) of ${movement} are still Git LFS pointers, so its animations will not load: run git lfs pull --include "rendering/bevy-explorer/source/movement-scene/**" in dcl-one.`)
  }
  return { errors, warnings }
}
