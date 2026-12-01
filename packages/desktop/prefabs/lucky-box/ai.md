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

There is nothing to import. Two params:

- `messages`: a list of short lines (default "Lucky you!", "Try again later", "Today is your day").
  One is picked at random per opening. Empty lines are skipped; a line over 60 characters is cut.
  An empty list still opens the box, with no message. It is a list, which only the inspector can
  set: a placePrefab or setParams request that names it is refused, so tell the creator to edit the
  lines in the placed box's Script card.
- `cooldown`: seconds the box stays open (default 5, between 1 and 600), settable in placePrefab or
  setParams. Clicks while it is open do nothing; it closes when the cooldown ends and the next
  click opens it again.

The message uses the scene's UI Theme and sits in the shared HUD's top slot (`addHudItem` from the
module header in `src/scripts/runtime/hudLayout.tsx`), so it stacks with other HUDs instead of
overlapping them.

The lid hangs under "… Lid Hinge", the root's child with no mesh of its own that holds the lid; the
script finds it by that shape, not by name, and turns it. Keep the hinge bare (no mesh or collider), and
keep the body and lid colliders, or the box stops opening or stops taking clicks. Recolour the body and
lid freely; to resize the box, scale the root evenly on all three axes, not the body (the hinge sits on the body's top edge).

## Do / Don't

- DO keep lines short: the notice fits two lines of about 30 characters, 340 px wide at 1920×1080.
- DON'T write a pointer handler for the box's body or lid in another script — the SDK keeps one
  per entity, so yours would replace the box's own.
- DON'T use it for anything other players must also see; announce that from the server instead.

## Example

"A fortune box by the door that resets after 10 seconds":

    { "type": "placePrefab", "slug": "lucky-box", "name": "Fortune Box", "params": { "cooldown": 10 } }

then tell the creator to replace the three default lines in its Script card's Messages list.
