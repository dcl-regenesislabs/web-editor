import { expect, it, vi } from 'vitest'
import { context } from 'esbuild-wasm'
import { readFileSync } from 'node:fs'
import { SceneBuildSession } from './scene-build'
import type { SdkSnapshot } from './snapshot'

vi.mock('./composite', () => ({
  isEditorScene: () => false,
  readComposites: () => ({ diagnostics: [], scripts: new Map(), compositeLines: [], maxCompositeEntity: 512 })
}))

it('bundles SDK script utilities containing type-only imports and declarations', async () => {
  const snapshot: SdkSnapshot = {
    files: {},
    meta: {
      sdkVersion: 'test', sdkCommandsVersion: 'test', inspectorVersion: 'test', esbuildVersion: 'test',
      aliases: {}, provided: {}, placeholders: { entrypoint: 'ENTRY', scriptImports: 'IMPORTS', scriptsArray: 'SCRIPTS' },
      entrypoint: { scene: "export { run } from '~sdk/script-utils'", editorScene: '' },
      scriptUtils: "import type { Entity } from '@dcl/ecs'; declare global { var marker: Entity }; export function run(value: Entity) { return value }"
    }
  }
  let release = async () => {}
  const session = new SceneBuildSession({ context: async (options) => {
    const build = await context(options)
    release = () => build.dispose()
    return build
  } }, snapshot)
  const encode = (value: string) => new TextEncoder().encode(value)
  try {
    const result = await session.build(new Map([
      ['scene.json', encode('{"main":"bin/index.js","runtimeVersion":"7"}')],
      ['tsconfig.json', encode('{}')], ['src/index.ts', encode('export function main() {}')]
    ]), {})
    expect(result.failure, JSON.stringify(result.diagnostics)).toBeUndefined()
    expect(result.bundleFile).toBe('bin/index.js')
    expect(result.outputs.get('bin/index.js')?.length).toBeGreaterThan(0)
  } finally { await release() }
})

it('builds an older Blank scene whose asset-packs stub predates the events entry point', async () => {
  const snapshot: SdkSnapshot = {
    files: {},
    meta: {
      sdkVersion: 'test', sdkCommandsVersion: 'test', inspectorVersion: 'test', esbuildVersion: 'test',
      aliases: {}, provided: {}, placeholders: { entrypoint: 'ENTRY', scriptImports: 'IMPORTS', scriptsArray: 'SCRIPTS' },
      entrypoint: { scene: "export { run } from '~sdk/script-utils'", editorScene: '' },
      scriptUtils: "import { getActionEvents } from '@dcl/asset-packs/dist/events'; export function run() { return getActionEvents(512) }"
    }
  }
  const encode = (value: string) => new TextEncoder().encode(value)
  const files = new Map([
    ['scene.json', encode('{"main":"bin/index.js","runtimeVersion":"7"}')],
    ['tsconfig.json', encode('{}')], ['src/index.ts', encode('export function main() {}')],
    ['package.json', encode('{"dependencies":{"@dcl/asset-packs":"file:./vendor/asset-packs-stub"}}')]
  ])
  for (const file of ['package.json', 'dist/index.js', 'dist/index.d.ts', 'dist/scene-entrypoint.js']) {
    const path = `vendor/asset-packs-stub/${file}`
    files.set(path, readFileSync(new URL(`../../kit/templates/blank/${path}`, import.meta.url)))
  }
  let release = async () => {}
  const session = new SceneBuildSession({ context: async (options) => {
    const build = await context(options)
    release = () => build.dispose()
    return build
  } }, snapshot)
  try {
    const result = await session.build(files, {})
    expect(result.failure, JSON.stringify(result.diagnostics)).toBeUndefined()
    expect(result.outputs.get('bin/index.js')?.length).toBeGreaterThan(0)
  } finally { await release() }
})

it('diagnoses an unbound SDK JSX factory on a deferred render path before Play', async () => {
  const snapshot: SdkSnapshot = {
    files: { 'node_modules/@dcl/sdk/react-ecs.js': 'export default { createElement() {} }' },
    meta: {
      sdkVersion: 'test', sdkCommandsVersion: '', inspectorVersion: '', esbuildVersion: '',
      aliases: { '@dcl/sdk/react-ecs': 'node_modules/@dcl/sdk/react-ecs.js' }, provided: {},
      placeholders: { entrypoint: 'ENTRY', scriptImports: 'IMPORTS', scriptsArray: 'SCRIPTS' },
      entrypoint: { scene: 'export * from "ENTRY"', editorScene: '' }, scriptUtils: ''
    }
  }
  const encode = (s: string) => new TextEncoder().encode(s)
  const files = new Map([
    ['scene.json', encode('{"main":"bin/index.js","runtimeVersion":"7"}')],
    ['tsconfig.json', encode('{"compilerOptions":{"jsx":"react","jsxFactory":"ReactEcs.createElement"}}')],
    ['src/index.ts', encode("export { view } from './Score'")]
  ])
  let dispose = async () => {}
  const session = new SceneBuildSession({ context: async options => {
    const build = await context(options)
    dispose = () => build.dispose()
    return build
  } }, snapshot)
  const view = 'const Chip = () => null\nexport const view = (show: boolean) => show ? <Chip /> : null'
  try {
    for (const header of ['', "import type ReactEcs from '@dcl/sdk/react-ecs'\n"]) {
      files.set('src/Score.tsx', encode(header + view))
      const result = await session.build(files, {})
      expect(result.diagnostics).toContainEqual(expect.objectContaining({
        severity: 'error', message: expect.stringContaining("import ReactEcs from '@dcl/sdk/react-ecs'"), line: header ? 3 : 2
      }))
    }
    for (const header of ["import ReactEcs from '@dcl/sdk/react-ecs'", '/** @jsx h */\nfunction h() {}']) {
      files.set('src/Score.tsx', encode(header + '\n' + view))
      const result = await session.build(files, {})
      expect(result.failure, JSON.stringify(result.diagnostics)).toBeUndefined()
    }
  } finally { await dispose() }
})

it('catches a missing method on an imported SDK component before running the scene', async () => {
  const snapshot: SdkSnapshot = {
    files: { 'node_modules/@dcl/ecs/index.js': 'export const GltfContainer = { deleteFrom() {} }' },
    meta: {
      sdkVersion: 'test', sdkCommandsVersion: '', inspectorVersion: '', esbuildVersion: '',
      aliases: { '@dcl/sdk/ecs': 'node_modules/@dcl/ecs/index.js' }, provided: {},
      componentMethods: { GltfContainer: ['deleteFrom'] },
      placeholders: { entrypoint: 'ENTRY', scriptImports: 'IMPORTS', scriptsArray: 'SCRIPTS' },
      entrypoint: { scene: 'export * from "ENTRY"', editorScene: '' }, scriptUtils: ''
    }
  }
  const encode = (s: string) => new TextEncoder().encode(s)
  const files = new Map([
    ['scene.json', encode('{"main":"bin/index.js","runtimeVersion":"7"}')], ['tsconfig.json', encode('{}')]
  ])
  let dispose = async () => {}
  const session = new SceneBuildSession({ context: async options => {
    const build = await context(options)
    dispose = () => build.dispose()
    return build
  } }, snapshot)
  const source = (method: string) => encode(`import { GltfContainer as Model } from '@dcl/sdk/ecs'
export function main() { Model.${method}(1) }
export function other(Model: { deleteOrIgnore(n: number): void }) { Model.deleteOrIgnore(2) }`)
  try {
    files.set('src/index.ts', source('deleteOrIgnore'))
    const broken = await session.build(files, {})
    expect(broken.diagnostics).toEqual([expect.objectContaining({ severity: 'error', line: 2,
      message: expect.stringMatching(/GltfContainer\.deleteOrIgnore.*deleteFrom/) })])
    files.set('src/index.ts', source('deleteFrom'))
    const repaired = await session.build(files, {})
    expect(repaired.failure, JSON.stringify(repaired.diagnostics)).toBeUndefined()
  } finally { await dispose() }
})
