---
prefab: announcer
claims-messages: announce
---

# Announcer — AI guide

A themed message for a few seconds. For a no-code local message, place a Trigger Area, then place Announcer.
Choose the area in Zone, edit Message, and choose enter or exit. Play and walk into the area: this player's
message appears immediately. Hold Seconds controls duration. UI Theme controls its palette.

The same notice shows server announcements for shared game moments. A scene with Game Flow already has
it: Game Flow shows its winners line with no Announcer placed. Place an Announcer for a Trigger Area
message, for a scene without Game Flow, or to change how long a line stays and its size.

The project copy is normally custom/announcer/ — check what is on disk, a second
copy is custom/announcer_2/.

## When to use

For moments: "The flag is taken", "A climber made it". Place ONE anywhere; it is
invisible. It draws in the shared HUD layout at the bottom centre, beside any HUD
or window of your own; a second copy adds no second notice.

Do NOT use it for anything a late joiner must see — a score, a carrier, a
countdown. Those are facts and belong in `game.state` with a board or a sign
reading them.

## API

- `zone`: choose a Trigger Area, or leave empty for server announcements only.
- `message`: the text shown locally when this player crosses that area.
- `when`: enter or exit.

There is nothing to import. The channel is one broadcast name every script
already has:

    game.broadcast('announce', { text: 'Round over — the tower is rebuilt' })

- WHICH SIDE: the call goes on the SERVER, inside the `if (isServer())` branch —
  in a `game.onRequest`, `game.onRoundStart`, `game.every` or `game.onEnterArea`
  handler. A broadcast from a client reaches nobody.
- `game.broadcast('announce', { text }, player)` narrows it to one player — only
  that player's client receives it.
- The payload is `{ text }`; a plain string works too. Keep a line under about 70
  characters: it wraps onto two lines at most, over 140 is trimmed, and empty text
  shows nothing. Optional `key` and `vars` name the moment (Game Flow sends
  `round.winners`); `text` is what is shown.
- Do NOT register your own `game.onBroadcast('announce', …)` unless you draw the
  line yourself: while any script listens for that name, this notice stays hidden
  and silent, so the line is never shown twice.
- A line for this player only, from client code:
  `import { announce } from './runtime/announce'`, then `announce('Checkpoint!')`.

Params of the prefab's script — set them in the placePrefab request:

- `holdSeconds`: how long a message stays up (default 4, max 60).
- `fontSize`: text size at 1920×1080 (default 20; phones need at least 20).

## Do / Don't

- DON'T announce from the client half of a script. `game.broadcast` is a server
  verb; a client that calls it reaches nobody, itself included.
- DON'T announce the same thing every frame. Broadcast it once, where the
  decision is made — and `update()` runs on the server too, so a broadcast there
  fires ~41 times a second.
- DO pair it with a board: the announcement is the moment, the board is the fact.

## Example

"Tell everyone when someone takes the flag": in the server branch that decides it,

    start(): void {
      if (isServer()) {
        game.onRequest('takeFlag', (_data, player) => {
          game.setState({ flag: { carrier: player } })
          game.broadcast('announce', { text: 'The flag is taken!' })
          return { ok: true }
        })
        return
      }
    }
