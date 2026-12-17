// scripts/sync-mining-template.mjs: the alias rewrite it shares with the editor, and the one guard
// it enforces against the repo, that the Gold Mine's copies are its masters'.
import { describe, expect, it } from 'vitest'
import { differences, resolveRuntimeAlias } from './sync-mining-template.mjs'

describe('resolveRuntimeAlias', () => {
  it('points ~runtime/ at the shared copy from wherever the file sits', () => {
    expect(resolveRuntimeAlias("import { game } from '~runtime/game'", 'custom/shop/scripts/shop.ts'))
      .toBe("import { game } from '../../../src/scripts/runtime/game'")
    expect(resolveRuntimeAlias('import { a } from "~runtime/pure/a"', 'custom/node/scripts/pure/b.ts'))
      .toBe('import { a } from "../../../../src/scripts/runtime/pure/a"')
  })

  it('leaves other imports and a mention in prose alone', () => {
    const text = "import { x } from './x'\n// the ~runtime/ alias"
    expect(resolveRuntimeAlias(text, 'custom/a/scripts/a.ts')).toBe(text)
  })
})

describe('the Gold Mine template', () => {
  it('carries its masters: prefab copies, runtime modules, icons and stub', () => {
    const behind = differences().map(({ rel, change }) => `${change}: ${rel}`)
    expect(behind, 'a master changed: run node scripts/sync-mining-template.mjs').toEqual([])
  })
})
