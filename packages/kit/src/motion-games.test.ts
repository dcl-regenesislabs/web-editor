import { expect, it } from 'vitest'
import { games, play } from '../fixtures/motion-lab/games'

function run(trial: typeof games[number], pattern: number[], control = trial.bot) {
  const match = play(trial)
  for (let i = 0; i < 1500; i++) {
    const state = match.advance(pattern[i % pattern.length], control)
    const { frame, view, won, hits, score } = state
    const p = frame.position, eye = view.position
    if (![p.x, p.y, p.z, eye.x, eye.y, eye.z, frame.heading, frame.speed].every(Number.isFinite)) {
      throw Error(trial.name + ' produced a non-finite pose at ' + frame.time)
    }
    if (state.done) return { won, hits, points: score.points, p, time: frame.time }
  }
  throw Error(trial.name + ' failed to terminate')
}

for (const trial of games) {
  it(trial.name + ' requires input and resolves on the same physics tick across render rates', () => {
    const expected = run(trial, [1 / 60])
    expect(expected.won).toBe(true)
    for (const pattern of [[1 / 30], [1 / 120], [1 / 144], [1 / 60, 1 / 144, 0.092, 1 / 30]]) {
      expect(run(trial, pattern)).toEqual(expected)
    }
    expect(run(trial, [1 / 60], () => ({})).won).toBe(false)
    if (trial.shortcut) expect(run(trial, [1 / 60], trial.shortcut).won).toBe(false)
  })
}
