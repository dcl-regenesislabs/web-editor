# Reusable decisions

## route
Compare travel with the fastest plausible jump or glide. Validate earned milestones in run state and explain missing ones. Keep legitimate shortcuts. Give falls a short, safe recovery.

## encounter
Test both approaches. Compare warning duration times player speed with reach. Allow a response. Drive cue, consequence and recovery from actor state. Cancel on lost target or reset.

## weather
Visible weather needs moving particles or geometry in the player camera throughout the route. Sound alone misses it. Track the viewer with a bounded world-space emitter for falling rain or snow.

## work
Drive hands, moving parts and sound from one activity. Use stationActivity for a Work Station. Align contact. Stop loops on release, lost range or restart. Complete exactly once.

## puzzle
Choose reachable starts by solving backwards. Shuffle length can overstate difficulty. Teach one relationship, then change what a familiar action affects. Keep clues available and allow recovery.

## discovery
Use sound, silhouette or movement to reveal a destination. Let an earlier observation change what the player understands or reaches later. Preserve discoveries across detours. Respect quiet play.

## social
Share progress and feedback. Give late arrivals a useful action. Release abandoned roles on departure. Prevent duplicate rewards. Keep deliberately cooperative goals cooperative.

## motion
Place pivots at the point of contact. Separate moving parts, keep named clips and make idle and active poses readable from the gameplay camera. Parent visible parts to the animated root.

## signals
If supported, give panels, buttons and text unique uiTransform.elementId values or HUD kit ids. On phones use text ≥20, press targets ≥80 and keep buttons out of the left chat strip. Use declareTouchButtons from ./runtime/hudLayout for controls read. Prefer native pointer feedback over floating action labels.
