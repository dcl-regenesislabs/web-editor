# Three avatar emotes

![A Decentraland guest kicks, shades their eyes and looks around, then crouches on a snowboard.](emotes.gif)

Each clip moves the same guest avatar in Bevy Web. The three recordings play side by side. The board is a separate model.

| Motion | Try asking the assistant | Clip | Editable poses |
| --- | --- | --- | --- |
| Front kick | Give my avatar a quick right kick. Lift the knee, snap the foot forward, then recover. | [0.73 s GLB](animations/basalt-snap-44c89d81_emote.glb) | [Script](models/src/motion-basalt-snap-1d43643f.js) |
| Horizon scan | Make my avatar crouch, shade their eyes with one hand and slowly scan the horizon. | [7.17 s GLB](animations/horizon-scan-8c39a4cb_emote.glb) | [Script](models/src/motion-horizon-scan-3bddf33c.js) |
| Snowboard tuck | Bend my rider’s knees and spread their arms for balance. Keep both feet in the bindings. | [1.13 s GLB](animations/airtime-b20aefce_emote.glb) | [Script](models/src/motion-airtime-73002c76.js) |

These are suggested prompts. Use the linked files to reproduce the exact motions. The browser rebuilt each GLB byte-for-byte from its pose script on `65c57ea5`.

For the kick and scan, the demo calls `playAction` and uses `stopAction` on release. The kick repeats for comparison. The snowboard demo sets `AvatarMovement.animation.src` in Bevy and mounts the board at the feet. The clip controls posture. The game controller handles travel and jumps.
