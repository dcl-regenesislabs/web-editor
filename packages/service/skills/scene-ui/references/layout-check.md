# Checking the layout

Use the sample canvas below to reason about the layout in code. Review any measurements the creator supplies.

## The rules as checks

Let `A` be the interactable area on mobile and the screen inset area on desktop, as a rect:
`[left, top, W − left − right, H − top − bottom]`. Only visible nodes count.

| Rule | Fails when |
|---|---|
| **L1** | a `pointer` node's rect is not fully inside `A` |
| **L2** | a `pointer` node, or a node with a background or text that does not cover the whole canvas, intersects a visible native control's rect (desktop has none) |
| **L3** | a `pointer` node is shorter than 80 on its short side on mobile (48 on desktop; a window's main action than 96), or two `pointer` nodes are closer than 16 |
| **L4** | a text node's `fontSize` < 20 on mobile (< 16 on desktop), or its text is clipped. The sizes to aim for are higher: the table in `SKILL.md` |
| **L5** | a `pointer` node is covered (intersects) by a node with a higher `order` that also has `pointer` and is not its descendant |
| **L6** | a node of `kind: "area"` has an explicit width or height in its `uiTransform` |
| **L7** | a dialog (a node holding ≥ 1 button and a backdrop) is off the centre of `A` by more than 5% of the canvas; a toast without buttons is not in the top third |
| **L8** | a visible node's rect leaves the canvas, or a column's content height exceeds the area's height |

The H rules measure the HUD panels (in Decentraland Studio projects, the `hud:left|right|top|bottom:<n>` boxes
`addHudItem` draws) on the mobile canvas, in the HUD state only: the screen during play, with every window
closed and the touch buttons the scene declares on screen. A window is meant to cover the game while it is open.

| Rule | Fails when |
|---|---|
| **H1** | two HUD panels intersect |
| **H2** | the HUD panels together (overlaps counted once) cover more than **25%** of the canvas |
| **H3** | one HUD panel covers more than **15%** of the screen centre, the middle third both ways (`[533, 240, 533, 240]` on 1600 × 720) |
| **H4** | a HUD panel intersects a touch button the scene declares (reported as L2), measured mid-game: lists at their longest |
| **H5** | a slot's panels together sit away from every screen edge (further than the screen inset plus 48): the HUD floats over the game (reported as `H5-edge`) |
| **W1** | in the HUD state a window is still drawn (a `modal` with no `open()`), or a node that takes presses covers more than half the screen |

Why these numbers: a compact game HUD — a score, a timer, a hint — takes 15–20% of a phone screen, and one compact
panel in each of the four slots comes to about 15%; 25% leaves room for that and still fails a HUD that hides the
game. The centre is where the avatar, the crosshair and what the player acts on are. On a phone the left column
is drawn against the screen's left edge, outside the interactable area: x = 108, from y = 129 (below the explorer's
buttons row) to y = 432 (above the joystick), `hudSpace('left')` tall. That is the space the explorer's chat opens over, so it holds only glanceable,
non-interactive info the player can lose sight of while chatting (score, lives, a status line), and nothing when
the game needs the chat open; buttons and anything essential go right, top or in a window. On a phone the right
column ends above the action buttons (y ≈ 394 with four or more buttons, 439 with two or three, 519 with one):
`hudSpace('right')` from `./runtime/hudLayout` is its height, so size a growing list to it. Fix H2 by showing less
(D5): one line of score instead of a table, detail in a modal the player opens.

Report each failure with the rule, the node and the numbers: `L3 node 512 (Use button): 96×64, short side 64 < 80`.

## Simulating the mobile canvas without a phone

The mobile client numbers for a 1600 × 720 phone, landscape (for checks without a mobile client):

- screen inset: 108 / 32 / 108 / 45
- interactable: 436 / 32 / 108 / 45
- native controls with everything visible: large button `[1336, 519, 156, 156]`, arc buttons 80 wide
  around `(1414, 597)` at radius 167 (cluster ≈ `[1211, 394, 281, 281]`), joystick `[177, 444, 170, 170]` and
  its touch zone `[0, 240, 640, 480]`, emote `[108, 595, 80, 80]`, the explorer's buttons row
  `[108, 32, 360, 85]` and the chat column below it `[108, 117, 328, 558]`.

Hidden buttons leave the cluster smaller and a hidden joystick takes its zone with it: the slots each
visible button takes are in `touch-controls.md`. Check the scene’s
`TouchScreenControls`, so a panel over a button the scene hid is not an L2 failure.

## What a clean check does not prove

Thumb comfort (D1–D2), whether a dialog reads well (D3), feedback timing (D4) and text legibility at arm's
length are not measured: follow those rules as you write the UI, then trust the clean check. Don't ask the
creator to try it on a phone.
