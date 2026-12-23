import { describe, expect, it } from 'vitest'
import { requestsNewGame, scopeQuote } from './game-plan.ts'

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

it('distinguishes new games from planning, props and edits', () => {
  for (const text of ['Make a multiplayer game on an island.', 'Please build a racing game!', 'Create a platformer', 'I want a cozy game.', 'I’d like a Halloween horror game']) {
    expect(requestsNewGame(text)).toBe(true)
  }
  for (const text of ['Make a game menu', 'Build a prop for the game', 'Plan a new game', 'Make the game harder']) {
    expect(requestsNewGame(text)).toBe(false)
  }
})

it('treats a standalone game brief as a request to build, leaving questions and assets alone', () => {
  for (const text of [
    'A cozy tropical farming game on a little island. Grow pineapples.',
    'Make me a swashbuckling pirate treasure hunt at sunset.',
    'Build a treasure hunt with two hidden keys.',
    'An arcade game where you deliver parcels',
    'Create a new escape room in a haunted house.'
  ]) expect(requestsNewGame(text), text).toBe(true)
  for (const text of [
    'A game menu with a new icon', 'A map for my treasure hunt', 'A cozy farming game?',
    'Make a game plan', 'Make a treasure hunt map', 'Build a prop for a game',
    'Explain how to make an escape room', 'Make a door to the escape room'
  ]) expect(requestsNewGame(text), text).toBe(false)
})

it('reads a new game whose goal follows a colon, a dash or "to"', () => {
  for (const text of [
    // the example Simple mode offers (SIMPLE_EXAMPLES in the ui's chat-helpers.ts)
    'Make a game: find 10 hidden coins before time runs out',
    'Make a game - collect coins before the timer ends',
    'Create a racing game (two laps)',
    'Make a game to find coins',
    'Make an easy to learn game'
  ]) {
    expect(requestsNewGame(text)).toBe(true)
  }
  for (const text of ['Make a way to win', 'Make a sign: game over', 'Make a door to the game room']) {
    expect(requestsNewGame(text)).toBe(false)
  }
})
