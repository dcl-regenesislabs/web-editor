# Player movement, limits and nametags

## How far a player moves

Lay out distances for these default numbers, not for a walking person:

| | Default |
|---|---|
| Run / jog / walk | 10 / 8 / 1.5 m/s: a 64 m scene is crossed in about 6 s |
| Jump / running jump | 1 m / 1.5 m high: a running jump clears about 11 m of ground |
| Double jump | 2 m more height in the air |
| Glide | 6 m/s forward while falling 1 m/s: about 6 m forward per metre of height |

A running jump, double jump and glide together carry a player 30–40 m and over a 3 m wall. Measure
what matters in seconds of running, not metres: a flag or goal run at least 8–10 s, an enemy base no
closer than 5 s, checkpoints 3–5 s apart. When that does not fit the land, lengthen the route the player
must actually take (walls, cliffs, ramps up to a base) and take away what skips it:

- `InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableDoubleJump: true, disableGliding: true }) })`
  removes the double jump and the glide; `disableJump`, `disableRun`, `disableJog`, `disableWalk`,
  `disableEmote` and `disableAll` exist too. Remove the component to give them back.
- `AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, { runSpeed, jogSpeed, jumpHeight, runJumpHeight, doubleJumpHeight, glidingSpeed, glidingFallingSpeed })`
  tunes them instead: a flag carrier at `runSpeed: 6, jogSpeed: 5` with no double jump is the chase that
  makes capture the flag. Remove it to give the defaults back.

Both work only on `engine.PlayerEntity`, each client for its own player: the server sends the player's
client a message (a role, carrying the flag) and that client sets them. Set them back when the state ends:
on drop, death, respawn and a new round. A wall or gap the plan relies on is at least 3 m high or 12 m
wide, or the double jump and glide are off.

## Decide the moves from the rules

List every rule that depends on where a player can be: a gap or wall that keeps two sides apart, a
height limit on a touch or a hit, a distance a player must cover in time, a spot they must stay on, a
place they must not escape to. For each, ask whether a running jump, the double jump or the glide breaks
it (30-40 m of travel, 3 m of height, a fall that turns into a glide). When one does, turn that move off
for as long as the rule applies, or change the layout so the rule holds. When the game is about moving
(a course, a climb), keep the moves and tune them instead. With no such rule, the defaults stand.

A limit lasts as long as its rule: set it when the rule starts to apply (a round starts, a player joins
one in progress, picks something up) and remove it when it stops (the lobby, the round's end, a drop,
death, respawn), so a player who walks away has the defaults back. Phones show
the jump button whenever jumping is on (`declareTouchButtons` follows `disableJump`), so a game that
needs no jump turns it off for everyone instead of hiding the button.

## Who is who

`AvatarNametag.createOrReplace(player, { label: 'RED', backgroundColor: Color3.Red() })` adds a plate above
a player's name: a team, a role ("It", "Carrier") or a rank. Write it on the player's entity (the local
player, another player's entity found from their user id on each write, or an NPC with AvatarShape) and
delete it when they leave or the role ends. Every client writes the plates it shows; nothing is relayed.
Phones do not draw it yet: show the team on the player too or in the HUD, never only on the plate.
`showPlayerMarker(player, { label, color })` from `./runtime/playerMarkers` puts a coloured badge above any
player's head that every runtime draws (read its header); every client calls it for the players it shows,
from the shared state.
