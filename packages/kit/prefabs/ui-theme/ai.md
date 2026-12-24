---
prefab: ui-theme
---

# UI Theme — AI guide

## When to use

Place one UI Theme from the library and pick a Style that fits the game, then Play: Racing (carbon and yellow, square corners) for races, time trials and cars; Fantasy (dark wood and gold, round corners and a gold rim) for adventures, quests and magic; Arcade (deep violet, neon rim, pink) for party games, quizzes and score chasers; Cozy (cream and sage, very round, the one light style) for farms, islands, fishing, decorating and calm games; Sci-Fi (navy and cyan, near-square, thin cyan rim) for space, ships, cyberpunk and shooters; Decentraland for the brand's purple and pink; Own when the game has a look of its own (football, Halloween, candy): drawn for it with the `draw_ui_style` tool if you have it, else one of those shapes in its colours and fonts; Custom for Accent Color with Dark or Light. Run Progress, Announcer, and the 2D UI modes of Game Flow, Server Clock and Leaderboard share the palette. A single color change restyles their buttons, timers, scores, progress indicators and results together; text contrast is derived automatically. Keep one theme per scene.

## API

- `style`: Custom, Decentraland, Racing, Fantasy, Arcade, Cozy, Sci-Fi or Own. A preset brings its own colours, window pace, framed pictures (windows, buttons, close buttons, HUD chips; Fantasy's title ribbon) and fonts, and ignores accentColor and appearance. The editor copies the pictures to `assets/images/ui-styles/`; the kit draws them, so never draw a frame or load a font for a styled scene by hand. The fonts load on the web explorer; where a font does not load (no network, or a client such as the Unity desktop explorer that resolves no font names) the text keeps its layout in the built-in face.
- `ownStyle`: the Own style's recipe, a group: `shape` (Decentraland, Racing, Fantasy, Arcade, Cozy or Sci-Fi: the frame, buttons and pace it builds on), `panel` (the window), `button` (the main button, the title's ribbon or band, the HUD accent), `rim` (the frame's border and marks), `text` (the title; body text is a shade of it), `titleFont` and `bodyFont` (Google Fonts family names, e.g. "Mountains of Christmas", "Nunito"), `heading` (As the shape, Ribbon, Rule, Stripe, Band or None). `drawing` (the id `draw_ui_style` answers with; its art replaces the shape's; '' for none), and `window`, its windows' silhouette, from the same answer: Frame, Scroll (paper between two rollers), Sign (a board on chains under its title's) or Shield (short messages; its other windows are framed). `hud` and `shapes` true there mean it also has its own bar, clock, marks, ribbon, medals and win banner, which the kit's HUD pieces draw by themselves. Copy them all, never change them by hand. The editor bakes its pictures to `assets/images/ui-styles/own-<id>-*.png` when it saves; never write those files. A field out of range falls back to the shape's own, and a title too close to the panel is darkened or lightened until it reads. Pick a shape whose outline fits the game (Cozy round and soft, Fantasy wood and gold, Sci-Fi chamfered, Racing slanted, Arcade neon, Decentraland plain), then colours with a light text on a dark panel or the reverse.
- `accentColor`: six-digit hex color, edited with a color picker; Custom only.
- `appearance`: Dark or Light; Custom only.

For custom UI, build from the kit: the compact HUD pieces from `~runtime/hudKit` (`HudChip`, `HudObjective`, `HudStatus`, `HudBoard`, `HudTimer` for a clock, `<HudChip coin …/>` for money, `mark="goal"` for what the player collects, `HudBar` for health or progress, on its own and never in a panel, and `HudPanel` for a panel of your own), a big win with `showAward(title, { detail })` from `~runtime/award`, results, rewards, countdowns, dialogs and leaderboards from `~runtime/gameScreens`, a shop or a list of items from `~runtime/dclKit` or `~runtime/uiWindow` (a message or a choice is the Window prefab), and `UiText` and `uiSizes` from `~runtime/uiComponents` for text of your own, and place every panel with `addHudItem(slot, render)` from `~runtime/hudLayout` (its header documents the slots) instead of `ReactEcsRenderer.addUiRenderer`. Give `UiText` its `room` (the width it may take) or `DclText` its `width`: text is measured in the style's font and shrinks, then is cut, to stay in its box. `hudPanelBox(width, content)` gives the `inner` width left inside the style's border. Each panel declares width and height and is at most `HUD_COLUMN_WIDTH` wide; handlers go on actual buttons.

`ColorHex`, `EntityName`, `EntityNames`, `ZoneName` and `ZoneNames` from `~runtime/authoring` are string aliases that give constructor parameters color or entity pickers. Plural references are ordered comma-separated names; creators pick and reorder them in the inspector. Names must be unique and contain no commas. The assistant can provide arrays to the plural parameters.

## Do / Don't

- Use one theme per scene and small non-blocking HUDs; take text and button sizes from `uiSizes('hud' | 'window')` (on phones text 20 or more and presses 80 or more).
- Never put UI in the bottom corners or the screen's left edge: phones draw the joystick and the jump/E/F buttons there. Messages, rules and results are Window prefabs and shops are windows in the `modal` slot; both hide the touch controls while open.
- No hover-only states and no emoji in text.
- Do not write a separate palette for each prefab or use default pink SDK buttons.

## Example

For an obstacle race, place UI Theme with style "Racing", then place Run Progress and Announcer.
Their buttons, progress indicators, result panel and messages, and every kit window and HUD piece of the game's own
scripts, turn carbon black with a slanted steel frame, yellow buttons and the Denk One font. No scene script is needed.
For a Christmas game, place UI Theme with style "Own" and ownStyle `{ "shape": "Cozy", "panel": "#FFF8F0", "button": "#C62828",
"rim": "#2E7D32", "text": "#8B1A1A", "titleFont": "Mountains of Christmas", "bodyFont": "Nunito", "heading": "Ribbon" }`.
