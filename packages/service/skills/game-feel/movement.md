# Player movement, limits and nametags

## How far a player moves

Lay out distances for these default numbers, not for a walking person:

| | Default |
|---|---|
| Run / jog / walk | 10 / 8 / 1.5 m/s: a 64 m scene is crossed in about 6 s |
| Jump / running jump | 1 m / 1.5 m high: a running jump clears about 11 m of ground |
| Double jump | 2 m more height in the air |
| Glide | 6 m/s forward while falling 1 m/s: about 6 m forward per metre of height |

A running jump, double jump and glide together carry a player 30–40 m and over a 3 m wall.
A downhill approach adds range. Measure edge to edge from the highest accessible takeoff.
A 12 m gap or a 3 m wall alone will not separate zones with these abilities.

Use the game design for pacing and the location of checkpoints. Verify any route the rules
depend on against the strongest moves available to that player. Change the layout first.
When a game rule calls for different movement, the SDK offers these controls.

- For discrete inputs create `const pressed = createPressReader()` from `./runtime/playerControls` once per controller.
  Call `pressed(InputAction.IA_PRIMARY)` on update. For sustained input use `inputSystem.isPressed`.
- For stationary actions call `const release = lockTravel()` from `./runtime/playerControls` once on entry.
  Call `release()` on exit, cancel and reset. Use `{disableJump:true}` only when jumping must stop too.
  Walking, jogging and running have independent controls.
- For a new view, keep one `const camera = createGameCamera()` from `./runtime/gameCamera`.
  Call `camera.set({position, rotation, fov})` on entry and as the view moves. Call `camera.release()`
  on exit, cancel and reset. Pass 0 to `createGameCamera` for an intentional cut.
  A motion controller already owns its follow camera.
- For over-the-shoulder aiming call `const view = camera.aimOverShoulder(yaw, pitch)` each tick.
  It sets the camera from the live avatar. Pass degrees, negative pitch for up and an optional third
  argument `'left'` for the left shoulder. Once `view` is defined, center the sight at `view.pointAt(distance)`.
  Test hits from `view.position` along `view.forward`. Keep equipment clear of this ray.
- `InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableDoubleJump: true, disableGliding: true }) })`
  removes the double jump and the glide; `disableJump`, `disableRun`, `disableJog`, `disableWalk`,
  `disableEmote` and `disableAll` exist too. Remove the component to give them back.
- `AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, { runSpeed, jogSpeed, jumpHeight, runJumpHeight, doubleJumpHeight, glidingSpeed, glidingFallingSpeed })`
  tunes them instead: a flag carrier at `runSpeed: 6, jogSpeed: 5` with no double jump is the chase that
  makes capture the flag. Remove it to give the defaults back.

Both work only on `engine.PlayerEntity`, each client for its own player: the server sends the player's
client a message (a role, carrying the flag) and that client sets them. Set them back when the state ends:
on drop, death, respawn and a new round.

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
