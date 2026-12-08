import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { explorerSetupProblems } from './explorer-setup.mjs'

let explorer
const at = (...parts) => path.join(explorer, ...parts)
const write = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}

// a checkout set up as the docs say: engine folders copied, every pnpm install done, LFS pulled
beforeEach(() => {
  explorer = fs.mkdtempSync(path.join(os.tmpdir(), 'explorer-setup-'))
  write(at('deploy', 'web', 'engine', 'engine.js'), 'const glueUrl = new URL("./pkg/webgpu_build.js", import.meta.url).href;\n')
  write(at('deploy', 'web', 'engine', 'sandbox_host.js'), 'fetch(new URL("./pkg-scene/a.wasm", import.meta.url))\nfetch(new URL("./pkg-guest/b.wasm", import.meta.url))\n')
  for (const folder of ['pkg', 'pkg-scene', 'pkg-guest']) fs.mkdirSync(at('deploy', 'web', 'engine', folder))
  for (const dir of [['react-web'], ['react-web', 'bridge-scene'], ['movement-scene']]) {
    write(at(...dir, 'package.json'), '{}')
    fs.mkdirSync(at(...dir, 'node_modules'))
  }
  write(at('movement-scene', 'assets', 'animations', 'Jump.glb'), 'glTF binary')
})

afterEach(() => fs.rmSync(explorer, { recursive: true, force: true }))

it('finds nothing in a checkout set up as the docs say', () => {
  expect(explorerSetupProblems(explorer)).toEqual({ errors: [], warnings: [] })
})

it('stops at a checkout with no engine build', () => {
  fs.rmSync(at('deploy', 'web', 'engine', 'pkg'), { recursive: true })
  const { errors } = explorerSetupProblems(explorer)
  expect(errors).toHaveLength(1)
  expect(errors[0]).toContain('has no engine build')
})

it('names the engine folders the explorer loads and the copy left out', () => {
  fs.rmSync(at('deploy', 'web', 'engine', 'pkg-guest'), { recursive: true })
  expect(explorerSetupProblems(explorer).errors).toEqual([expect.stringContaining('lacks pkg-guest:')])
})

it('asks only for the folders this checkout’s engine loads', () => {
  write(at('deploy', 'web', 'engine', 'sandbox_host.js'), 'fetch(new URL("./pkg-scene/a.wasm", import.meta.url))\n')
  fs.rmSync(at('deploy', 'web', 'engine', 'pkg-guest'), { recursive: true })
  expect(explorerSetupProblems(explorer).errors).toEqual([])
})

it('stops at a skipped pnpm install of the HUD or the bridge scene, and only warns for the movement scene', () => {
  fs.rmSync(at('movement-scene', 'node_modules'), { recursive: true })
  fs.rmSync(at('react-web', 'bridge-scene', 'node_modules'), { recursive: true })
  const { errors, warnings } = explorerSetupProblems(explorer)
  expect(errors).toEqual([expect.stringContaining(`${at('react-web', 'bridge-scene')} has no node_modules`)])
  expect(warnings).toEqual([expect.stringContaining(`${at('movement-scene')} has no node_modules`)])
  fs.rmSync(at('movement-scene'), { recursive: true })
  expect(explorerSetupProblems(explorer).warnings).toEqual([])
})

it('reads the folders from template literals, imports and nested files too', () => {
  write(at('deploy', 'web', 'engine', 'sandbox_worker.js'), "import init from './pkg-rewrite/rewrite.js'\nconst w = new URL(`./pkg-worker/w.js${q}`, import.meta.url)\n")
  write(at('deploy', 'web', 'engine', 'workers', 'nested.js'), 'fetch(new URL("./pkg-nested/n.wasm", import.meta.url))\n')
  // a pkg folder's own JS is the build, not what the explorer loads
  write(at('deploy', 'web', 'engine', 'pkg', 'glue.js'), 'new URL("./pkg-inside/x.wasm", import.meta.url)\n')
  expect(explorerSetupProblems(explorer).errors).toEqual([expect.stringContaining('lacks pkg-nested, pkg-rewrite, pkg-worker:')])
})

it('warns, without stopping, when the movement scene’s assets are still LFS pointers', () => {
  write(at('movement-scene', 'assets', 'animations', 'Run.glb'), 'version https://git-lfs.github.com/spec/v1\noid sha256:00\nsize 1\n')
  const { errors, warnings } = explorerSetupProblems(explorer)
  expect(errors).toEqual([])
  expect(warnings).toEqual([expect.stringContaining('1 file(s)')])
  expect(warnings[0]).toContain('git lfs pull --include "rendering/bevy-explorer/source/movement-scene/**"')
})
