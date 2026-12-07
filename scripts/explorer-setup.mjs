// What an explorer checkout needs before `npm run dev` can run the editor in it, checked up front:
// without them the page does not fail, it retries ("scene runtime failed to load") or the player
// cannot move, and nothing on screen says why.
import fs from 'node:fs'
import path from 'node:path'

const SETUP = 'see docs/WEB-EDITOR.md "Develop locally"'
const LFS_POINTER = 'version https://git-lfs'

// The engine folders the explorer's own JS loads (pkg, pkg-scene, pkg-guest, …), read from that JS,
// so a checkout asks for exactly the folders its engine build has. Any string that starts with one
// counts, in any quote: the engine reaches them through `new URL("./pkg-…")`, template literals and
// `import './pkg-…'` alike. The pkg folders themselves are the build, not the explorer, and are not read.
const ENGINE_FOLDER = /["'`]\.\/(pkg[\w-]*)\//g

function engineFolders(engine) {
  const wanted = new Set(['pkg'])
  const read = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!entry.name.startsWith('pkg') && entry.name !== 'node_modules') read(file)
      } else if (entry.name.endsWith('.js')) {
        for (const [, folder] of fs.readFileSync(file, 'utf8').matchAll(ENGINE_FOLDER)) wanted.add(folder)
      }
    }
  }
  read(engine)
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
  const uninstalled = (dir) => fs.existsSync(path.join(dir, 'package.json')) && !fs.existsSync(path.join(dir, 'node_modules'))
  // without these the page fails with nothing on screen to say why
  for (const dir of [path.join(explorer, 'react-web'), path.join(explorer, 'react-web', 'bridge-scene')]) {
    if (uninstalled(dir)) errors.push(`${dir} has no node_modules: run pnpm install there; ${SETUP}.`)
  }
  // the movement scene only moves the player, and the explorer's vite says so itself when it is missing:
  // work that does not walk the avatar should still start
  const movement = path.join(explorer, 'movement-scene')
  if (uninstalled(movement)) {
    warnings.push(`${movement} has no node_modules, so the player will not move: run pnpm install there; ${SETUP}.`)
  }
  const pointers = filesUnder(path.join(movement, 'assets')).filter((file) => /\.(glb|png|wav|mp3)$/i.test(file) && startsWith(file, LFS_POINTER))
  if (pointers.length > 0) {
    warnings.push(`${pointers.length} file(s) of ${movement} are still Git LFS pointers, so its animations will not load: run git lfs pull --include "rendering/bevy-explorer/source/movement-scene/**" in dcl-one.`)
  }
  return { errors, warnings }
}
