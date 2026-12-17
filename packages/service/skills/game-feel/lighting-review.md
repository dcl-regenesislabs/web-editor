# Lighting for the playable scene

Use this when the brief calls for a fixed atmosphere, a day/night mechanic, or a
model looks different in the game and its studio preview. Read
`lighting-environment/SKILL.md` for SDK payloads. Choose the time and contrast from
the requested style; noon is useful for diagnosis, not a default for every game.

## Fixed time and ownership

The tested stock mobile runtime (`e891546`, package 0.1.0) did not apply
`scene.json.skyboxConfig.fixedTime`. The editor preserved that metadata. Setting
`SkyboxTime` on `engine.RootEntity` changed the same view from dark to daylight.
This establishes that component's effect, not identical lighting across renderers.

For a fixed atmosphere, keep the authored metadata and initialize the matching
root component once in the scene's client-side lighting controller:

```ts
import { engine, SkyboxTime } from '@dcl/sdk/ecs'
import { isServer } from '@dcl/sdk/network'

// Inside the attached lighting script's start(), using its fixedTime parameter:
if (!isServer()) {
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: this.fixedTime })
}
```

The script can be attached to an ordinary entity; the component targets the
scene root, not that attachment entity. Match its time to the intended metadata
setting, including the World setting when present. Seconds since midnight:
0 = midnight, 21600 = 06:00, 43200 = noon, 64800 = 18:00.

Inspect existing lighting code before adding a controller. When the game owns
a string phase, bind the client once at startup with the same names as the server.

```ts
import { bindSky } from './runtime/sky'
import { game } from './runtime/game'

bindSky(game, 'phase', { gathering: 'morning', warning: 'dusk', defense: 'night', result: 'night' })
```

Use one binding per world and omit the fixed Sky prefab in that case. This also
sets the initial light for late joiners. Check the ground and horizon as well as
the phase label. A game with deliberate
time changes should update the same root component from its existing state;
do not add a competing fixed-noon system. A scene that should follow global time
needs neither a fixed override nor an automatic rewrite by the compiler.

Deleting `SkyboxTime` returns control to the client's fallback. Do not promise
that deletion restores scene metadata on every client: the tested mobile path
falls back to its configured/global clock. To return to an authored fixed time
after a gameplay event, explicitly restore that value through the owner.

## Judge the cause before changing the asset

A game turn's two pictures are the comparison: the same game under the intended
light on desktop and in the actual mobile preview. A successful component write
does not establish the requested appearance, and a phone-shaped desktop view does
not show mobile lighting.

A dark surface can be caused by environment light, material response, normals or
missing textures. Name the one cause the pictures and the model's own data point
to and change that, in the turn's one batch of fixes. Preserve deliberate dark
scenes while making action targets readable. Decorative lamps and emissive
surfaces do not establish illumination of surrounding geometry; judge that in
the pictures before adding or tuning `LightSource`.

Do not infer the effective mobile quality profile from the local-preview footer:
in the tested runtime its label used a default while profile initialization was
skipped. Report observed rendering, not an assumed preset. Three.js studio lights,
tone mapping and post-processing are not exported as a DCL scene environment.
