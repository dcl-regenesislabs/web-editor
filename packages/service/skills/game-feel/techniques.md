# Reusable decisions

## route
Estimate intended travel and the fastest plausible alternative with current movement settings. A jump or glide can skip a trigger. For required progress, validate earned milestones where the run state lives and explain any missing one. Reward legitimate shortcuts. Give a fall a short, safe recovery.

## encounter
Make the trigger reachable on an ordinary approach. Compare warning duration times player speed with effect radius. Let an attentive player respond, but check whether ordinary movement makes the event irrelevant. Show anticipation, consequence and recovery from the same actor state. Cancel on lost target or reset.

## weather
Visible weather needs moving particles or geometry within the player camera throughout the route. An audio loop alone misses it. Keep a bounded emitter near the viewer, update its position with movement, and use world-space particles for falling precipitation. Stop and recycle on exit.

## work
Drive held item, worker pose, moving part and sound from the same activity. Use stationActivity for a Work Station. Align the tool with its contact point. Release, lost range and restart must stop the right loops. Leave a readable paused or ready state. Complete exactly once.

## puzzle
Choose reachable starts by solving them or working backwards. Shuffle length can overstate difficulty. Teach one relationship, then change what a familiar action affects. Keep undo or a way back after a bad choice, and never let an earlier clue become inaccessible.

## discovery
Let a sound, silhouette or movement reveal a destination. Let an earlier observation change what the player understands or can reach later. Preserve discoveries across a detour. Respect quiet play and intentional wandering.

## social
Decide who owns progress, who sees the feedback and what happens if a participant leaves. Give arriving players a useful action in the current state. Avoid duplicate rewards on simultaneous requests. Keep deliberately cooperative goals cooperative.

## motion
Design the silhouette and pivot around the moment of contact. Separate moving parts, preserve the named clips and make idle and active poses readable from the planned camera. For a moving actor, keep visible parts parented to its animated root.

## signals
If supported, use a unique stable uiTransform.elementId on every panel, button and text, or HUD kit id props. On phones use text ≥20, press targets ≥80 and keep buttons out of the left chat strip. Use declareTouchButtons from ./runtime/hudLayout for only the controls read. Prefer native pointer feedback over floating action labels. Show interruption and recovery locally.
