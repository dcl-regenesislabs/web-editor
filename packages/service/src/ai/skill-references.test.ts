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
})
