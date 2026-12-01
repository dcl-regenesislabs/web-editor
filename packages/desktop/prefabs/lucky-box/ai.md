---
prefab: lucky-box
---

# Lucky Box — AI guide

A box a player clicks to open: the lid swings up, one random line from its messages shows at the top
of the screen for 3 seconds, and the box closes again after its cooldown. Single player: everything runs
on the player's own client, there is no Multiplayer Server half and nothing is synced to other players.

The project copy is normally custom/lucky_box/ — check what is on disk, a second copy is custom/lucky_box_2/.

## When to use

"Put a fortune box / surprise chest / mystery crate here that says something when clicked." Place one
per spot, as many as the scene wants; each keeps its own lines and cooldown. Not for prizes every player
must agree on — it picks on the clicking player's client, so two players see different lines.

## API

There is nothing to import. Set its params in the placePrefab or setParams request:

- `messages`: a list of short lines, e.g. `["Lucky you!", "Try again later", "Today is your day"]`.
  One is picked at random per opening. Empty lines are skipped; a line over 140 characters is cut.
  An empty list still opens the box, with no message.
- `cooldown`: seconds the box stays open (default 5, between 1 and 600). Clicks while it is open do
  nothing; it closes when the cooldown ends and the next click opens it again.

The message uses the scene's UI Theme and sits in the shared HUD's top slot (`addHudItem` from the
module header in `src/scripts/runtime/hudLayout.tsx`), so it stacks with other HUDs instead of
overlapping them.

The lid is the child named "… Lid Hinge" under the box root; the script turns it. Keep that child, and
keep the body and lid colliders, or the box stops opening or stops taking clicks. Recolour or rescale
the body and lid freely.

## Do / Don't

- DO keep lines short: the notice is one line, about 340 px wide at 1920×1080.
- DON'T write a pointer handler for the box's body or lid in another script — the SDK keeps one
  per entity, so yours would replace the box's own.
- DON'T use it for anything other players must also see; announce that from the server instead.

## Example

"A fortune box by the door with three fortunes that resets after 10 seconds":

    { "type": "placePrefab", "slug": "lucky-box", "name": "Fortune Box",
      "params": { "messages": ["Good news is coming", "Look behind you", "Not today"], "cooldown": 10 } }
