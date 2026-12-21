import { createHash } from 'node:crypto'

// Only transform the exact runtime whose declarations are checked against TypeScript in the test.
const GAME_SOURCE = 'c30aff54790516fadda2a65b27fa1f6c1094f8ed22aa3f3f591f141521fe5d32'

const TYPES = `import type { Entity } from '@dcl/sdk/ecs'
type Player = string
type Rng = () => number
interface Vec3 { x: number; y: number; z: number }
interface RoundInfo { id: string; number: number; seed: number; phase: number; phaseStartMs: number; configVersion: number }
`

export function gameReference(source: string): string | undefined {
  const text = source.replaceAll('\r\n', '\n')
  if (createHash('sha256').update(text).digest('hex') !== GAME_SOURCE) return
  const helpers = text.slice(text.indexOf('/** A setup problem'), text.indexOf('// Each top-level game.state key'))
  const game = text.slice(text.indexOf('export const game = {'), text.lastIndexOf('armTick(driver())'))
  // In this revision every public function closes at its signature's indentation.
  const declarations = (helpers + game)
    .replace(/^( *)([^\n]*\): .+?) \{\n[\s\S]*?^\1\},?$/gm, '$1$2;')
    .replaceAll('export function ', 'export declare function ')
    .replace('export const game = {', 'export declare const game: {')
    .replace(/^  get (\w+)\(\):/gm, '  readonly $1:')
  return TYPES + declarations.trimEnd()
}
