# Reusable decisions

## route
Keep shortcuts but enforce required goals through jump and glide. Accept ordered goals in sequence. After restart, wait for the player at spawn before checking positions again.

## encounter
Trigger encounters on any valid approach and allow a response. Compare distance traveled during the warning with reach. Drive cues and recovery from actor state. Cancel on lost target or reset.

## weather
Keep moving weather in view along the route. Sound alone misses it. For traveling rain or snow use Ambient Particles at scene root with followPlayer true and spread 20.

## timing
Allow travel, work and a decision before expiry. Call taskDeadline once per offer on the server. Queue competing jobs, skip null results and preserve shared clocks on join.

## work
Sync hands, parts and sound to work (stationActivity for Work Station). Align contact. Stop loops on release, lost range or restart. Complete exactly once.

## display
Use createItemDisplay(unitEntity, parent, position, scale) from ./runtime/carry for one portable GLB. Keep fixed supports separate. Wrist +Y points down at rest. Check the held pose. Call remove() on release.

## puzzle
Choose reachable starts by solving backwards. Shuffle length can overstate difficulty. Teach one relationship, then change what a familiar action affects. Keep clues available and allow recovery.

## discovery
Use sound, silhouette or movement to reveal a destination. Let an earlier observation change what the player understands or reaches later. Preserve discoveries across detours. Respect quiet play.

## social
Give late arrivals a useful action and free abandoned roles on departure. Share progress and cues. A personal retry keeps team progress. Prevent duplicate rewards.

## motion
Place pivots at the point of contact. Separate moving parts, keep named clips and make idle and active poses readable from the gameplay camera. For rides, mark a safe side dock outside the path. Wait for boarding, show departure and confirm arrival.

## signals
In TS or TSX call ./runtime/hudKit mountCompactHud(()=>({objective,action:{label:'Start',onClick:start}})) once on client. Use goals:[{label,done}], bright names, image icons. Custom UI via ./runtime/hudLayout addHudItem(slot,render) left/top/right/bottom/modal. Give text/buttons unique uiTransform.elementId, width, height. Phone text ≥20, buttons ≥80×80. Use hudLayout declareTouchButtons for controls read, [InputAction.IA_JUMP] for movement and pointer only. Native pointer feedback.
