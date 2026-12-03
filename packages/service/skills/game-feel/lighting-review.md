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

Inspect existing lighting code before adding a controller. A game with deliberate
time changes should update the same root component from its existing state;
do not add a competing fixed-noon system. A scene that should follow global time
needs neither a fixed override nor an automatic rewrite by the compiler.

Deleting `SkyboxTime` returns control to the client's fallback. Do not promise
that deletion restores scene metadata on every client: the tested mobile path
falls back to its configured/global clock. To return to an authored fixed time
after a gameplay event, explicitly restore that value through the owner.

## Judge the cause before changing the asset

Compare the same model, camera and material under the intended light in desktop
and actual mobile `view` captures. Let a sky transition settle before judging it.
Check both the gameplay view and a useful close-up. A successful component write
does not prove the requested appearance, and a phone-shaped desktop view does
not test mobile lighting.

A dark surface can be caused by environment light, material response, normals or
missing textures. Change one cause and compare again. Preserve deliberate dark
scenes while making action targets readable. Decorative lamps and emissive
surfaces do not establish illumination of surrounding geometry; inspect that
separately before adding or tuning `LightSource`.

Do not infer the effective mobile quality profile from the local-preview footer:
in the tested runtime its label used a default while profile initialization was
skipped. Report observed rendering, not an assumed preset. Three.js studio lights,
tone mapping and post-processing are not exported as a DCL scene environment.
