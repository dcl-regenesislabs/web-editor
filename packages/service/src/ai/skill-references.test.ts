import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

// The game-systems references quote prefab and runtime code for the assistant to copy; a quote that no
// longer matches the kit teaches it code the editor stopped shipping.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
const references = path.join(root, 'packages/service/skills/game-systems/references')

describe.each(readdirSync(references).filter((name) => name.endsWith('.md')))('%s', (name) => {
  const text = readFileSync(path.join(references, name), 'utf8')
  const quotes = [...text.matchAll(/### `([^`]+)`\n\n```tsx?\n([\s\S]*?)\n```/g)]

  it('quotes the kit code as it is today', () => {
    expect(quotes.length).toBeGreaterThan(0)
    for (const [, file, code] of quotes) {
      expect(code.trim(), `${file} changed: copy it into ${name} again`).toBe(readFileSync(path.join(root, 'packages/kit', file), 'utf8').trim())
    }
  })

  it('states the contract as the prefab guide does', () => {
    const prefab = /### `prefabs\/([^/]+)\//.exec(text)?.[1]
    const contract = /## Contract the code keeps\n([\s\S]*?)\n## Source/.exec(text)?.[1]
    expect(prefab && contract, `${name} needs a contract section and a quoted prefab`).toBeTruthy()
    const guide = readFileSync(path.join(root, 'packages/kit/prefabs', prefab!, 'ai.md'), 'utf8').replace(/\r\n/g, '\n')
    // the opening line is the reference's own note on reading a guide as code to copy
    for (const line of contract!.split('\n').filter((l) => l.trim() !== '' && !l.startsWith('Written for the placed prefab'))) {
      expect(guide, `${name}: this contract line is not in prefabs/${prefab}/ai.md`).toContain(line)
    }
  })
})
