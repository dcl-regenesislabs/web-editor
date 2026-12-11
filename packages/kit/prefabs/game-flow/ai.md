---
prefab: game-flow
claims-state: game.state.flow
claims-rpc: gameFlow.start
---

# Game Flow — AI guide

Lobby, countdown, rounds, winners: the prefab that runs a game from start to end,
on top of `game.round`.

The project copy is normally custom/game_flow/ — check what is on disk, a second
copy is custom/game_flow_2/.

## When to use

Whenever the game is played in rounds: a race, a wave survival, a timed climb, a
scored match. Place ONE anywhere; it is a sign you can move or hide. A second
copy paints its own sign and drives nothing.

Do NOT write a phase machine, a lobby timer or a "round over" flag in a script —
this prefab owns all three, and two clocks writing one game never agree.

## API

There is nothing to import. Game Flow talks through the synced state and messages
every script already has:

- `game.state.flow` — `{ phase, endsAtMs, round, present }`. `phase` is
  `'lobby' | 'round' | 'intermission'`; `endsAtMs` is a `game.now()` instant
  (0 while the lobby is parked or an untimed objective is active); `round` counts rounds PLAYED, from 1; `present`
  is the head count. Read it, never write it.
- `game.round` / `game.onRoundStart` — the engine's round tuple, as always. Game
  Flow starts rounds with `game.newRound()`, so `game.round.number` and
  `game.state.flow.round` differ by the boot round. Key per-round validity on
  `game.round.id`, never on the number: the number counts rounds inside one wake
  of the Multiplayer Server and starts again at 1 after it sleeps, so a token
  written down in one wake would read as current in the next.
- `game.broadcast('announce', { text })` — Game Flow tells every player who won at
  the end of a round. If an Announcer is placed it shows the line; if not,
  nothing happens. Read custom/announcer/ai.md if one is placed.

WHICH SIDE: Game Flow decides everything on the SERVER and every client paints
the sign from `game.state.flow`. Read the state on either side; write nothing,
and call `game.newRound()` only from inside an `if (isServer())` branch.

Params of the prefab's script — set them in the placePrefab request:

- `roundSeconds`: how long a round lasts (default 300). With `endsWhen: 'script'`
  it is only a ceiling. Objective mode ignores this setting.
- `countdownSeconds`: how long the lobby counts down once enough players are in
  (default 10).
- `intermissionSeconds`: how long the winners stay up between rounds (default 10).
- `minPlayers`: players needed before a round starts (default 1).
- `startsWhen`: `'Start button'` (default: with enough players in, every
  player sees a Start button and the countdown begins when one presses it, so
  entering the scene never starts a game) or `'enough players'` (the countdown
  starts by itself). Start counts rounds from 1. When the scene empties (last
  player leaves or drops, published games too) it is back to the lobby at round
  0. Never build your own Start button or trigger; set this param. To playtest a
  round: Play, take a view picture, click the Start button at the top first.
- `endsWhen`: `'timer'` expires at the round deadline. In `'script'` mode the game
  can finish early and the same deadline acts as a ceiling. In `'objective'` mode
  the active round has no deadline or countdown and lasts until the server calls
  `game.newRound()`. All three use the lobby set by `startsWhen`.
- `boardKey`: the `game.state` key the winners line is read from (default
  `'leaderboard'`). Point a Leaderboard at the same key.
- `display`: `3D text` or `2D UI`. The screen timer uses UI Theme and includes
  the lobby countdown, current round and intermission. No custom HUD is needed.
- `position`: top, top left, top right or bottom, for the screen timer.
- Words players read, English by default — set them in the game's language:
  `gameTitle` (shown while players gather; empty shows `lobbyLabel`),
  `lobbyLabel` (`LOBBY`), `waitingLabel` (`Waiting for players`), `playersLabel`
  (`{present}/{needed}`, after the waiting label), `startingLabel` (`Starting`),
  `pressStartLabel` (`Press Start to play`), `startButtonLabel` (`Start`),
  `roundLabel` (`ROUND {round}`), `roundOverLabel` (`ROUND {round} OVER`), `nextRoundLabel` (`Next round in`,
  under the countdown between rounds; empty hides that line),
  `winnersLabel` (`Round over — {winners}`), `noWinnersLabel`. Keep the
  `{…}` placeholders; any other empty label falls back to English. These words stay
  as set while the game runs, so a game that switches language keeps them in
  its first language or draws its own round lines from `game.state.flow`.

For an individual obstacle-course timer use Run Progress. Game Flow owns shared
rounds and restarts everyone on a new round; do not add it merely to show a stopwatch.

## Ending a round from a script

Set `endsWhen: 'script'` and call `game.newRound()` inside a server handler when
your condition hits. Game Flow follows: it announces the winners of the round
that just ended and starts the new one. Never call `game.newRound()` on a client
and never both end the round and run your own intermission — the ceiling is the
only other thing that can end it, and it exists so a forgotten call cannot wedge
the round.

For an untimed shared goal, set `endsWhen: 'objective'`. Record each lit lantern
or solved switch in shared state so late joiners see progress and repeats cannot
complete it twice. When the celebration ends, call `game.newRound()` once from
the server. Continuous exploration can keep discoveries in `game.state` or
player data and omit Game Flow and its round resets.

## Do / Don't

- DON'T write `game.state.flow` from a script. Set the params instead.
- DON'T count players yourself for a lobby — `game.state.flow.present` is the
  server's own count, and a client has no roster to count.
- DON'T reset scores on a timer. Reset them in `game.onRoundStart`, which runs on
  the server for every round Game Flow or your script starts.
- DO write the board rows before the round ends, not after: the winners line is
  read from `boardKey` at that instant. Rows are `{ player, score }`-ish objects
  — `player`/`p`/`address` and `score`/`points`/`time` are all understood.

## Example

"End the round as soon as three players finish, and show the winners": place Game
Flow with `endsWhen: 'script'`, then in the server branch of your own script

    start(): void {
      if (isServer()) {
        game.onRequest('finish', (_data, player) => {
          const done = [...(game.state.finishers ?? []), player]
          game.setState({ finishers: done, leaderboard: board(done) })
          if (done.length >= 3) game.newRound()
          return { ok: true }
        })
        return
      }
    }
