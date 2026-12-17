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
For custom cargo use createItemDisplay(unitEntity, parent, position, scale) from ./runtime/carry on the client. Reuse one unit, never a pile. Call remove() on release.

## puzzle
Choose reachable starts by solving backwards. Shuffle length can overstate difficulty. Teach one relationship, then change what a familiar action affects. Keep clues available and allow recovery.

## discovery
Use sound, silhouette or movement to reveal a destination. Let an earlier observation change what the player understands or reaches later. Preserve discoveries across detours. Respect quiet play.

## social
Give late arrivals a useful action and free abandoned roles on departure. Share progress and cues. Prevent duplicate rewards. Keep deliberate cooperation.

## motion
Place pivots at the point of contact. Separate moving parts, keep named clips and make idle and active poses readable from the gameplay camera. Parent visible parts to the animated root.

## signals
In .ts use ./runtime/hudKit mountCompactHud(()=>({score,objective,action:active?null:{label:'Start',onClick:start}})) once on client. Use image paths or short names for icons. Symbol fonts can fail on phones. Custom UI via ./runtime/hudLayout addHudItem(slot,render), slot left/top/right/bottom/modal. Each text/button needs unique uiTransform.elementId, width, height. Phone text ≥20, buttons ≥80 both ways. Call hudLayout declareTouchButtons for controls read, [InputAction.IA_JUMP] for movement and pointer only. Use native pointer feedback.
