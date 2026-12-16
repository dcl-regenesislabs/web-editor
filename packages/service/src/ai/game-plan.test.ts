import { describe, expect, it } from 'vitest'
import { scopeQuote, inconsistentLayout } from './game-plan.ts'

describe('what creatorScope quotes', () => {
  const request = 'Haceme un juego donde tengo que juntar 10 monedas.'

  it.each([
    ['the creator\'s words', 'The creator fixed the win condition: "juntar 10 monedas".', 'found'],
    ['them with another case, accents and spacing', '«JUNTAR  10 monedas»', 'found'],
    ['a passage they never wrote', 'The creator fixed the win condition: "juntar 20 monedas".', 'missing'],
    ['nothing', 'The land cannot grow.', 'none'],
    ['nothing but apostrophes', "The creator's rules don't grow it.", 'none'],
    ['only blanks', '"   "', 'none'],
    ['two passages, one of them invented', '"juntar 10 monedas" and "en un minuto"', 'missing'],
    ['in curly quotes', '‘juntar 10 monedas’', 'found']
  ])('tells when it quotes %s', (_name, creatorScope, quote) => {
    expect(scopeQuote({ creatorScope }, request)).toBe(quote)
  })

  it('has nothing to tell without a creatorScope', () => {
    expect(scopeQuote({}, request)).toBeUndefined()
    expect(scopeQuote({ creatorScope: '  ' }, request)).toBeUndefined()
  })

  it('ignores accents, not a different word', () => {
    expect(scopeQuote({ creatorScope: '"llegar a la cima en menos de un minuto"' }, 'Llegá a la cima en menos de un minuto.')).toBe('missing')
    expect(scopeQuote({ creatorScope: '"Sobreviví cinco oleadas"' }, 'sobrevivi cinco oleadas')).toBe('found')
  })
})

describe('a first plan', () => {
  it('allows a compact game without a mandatory economy or route', () => {
    expect(inconsistentLayout({ singleView: true, areas: [{}, {}] }, true)).toContain('singleView')
    expect(inconsistentLayout({ footprint: { width: 64, depth: 64 } })).toBeUndefined()
    expect(inconsistentLayout({ footprint: { width: 64, depth: 64 }, creatorScope: 'The creator fixed the win condition: "juntar 10 monedas".' })).toBeUndefined()
  })
})
