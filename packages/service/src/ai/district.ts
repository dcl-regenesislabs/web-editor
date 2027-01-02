import { object } from '../../../contract/src/assistant.ts'
import { districtLight, districtSurfaces, planDistrict } from '../../../contract/src/district.ts'
import { districtSites } from './district-sites.ts'
import type { RecordedDesign } from './game-plan.ts'
import { environmentBrief, type SceneStyle } from './scene-palette.ts'

export const DISTRICT_RULE = `Standalone scenery requests only. Games use plan_game.world, which builds these surroundings around the game map automatically. Skip the following standalone steps for games.
Every village, town, city, graveyard, base or invented world is designed by you for its request with custom, described below, however ordinary it sounds: a medieval village deserves its own medieval too. Only plain nature (forest, beach, desert, snowfield, canyon) with no style asked for may use the ready-made surroundings: setting landscape with a theme.
Start with ONE standalone scene_request {type:"buildModel",into:"Terrain",district:{setting,layout,border,canopy,approach,seed,theme,weather,rise,radius,density,pond}}. Use this for the complete surroundings on untouched card terrain. This replaces the blank meadow, sets spawn facing a reserved landmark clearing and builds the land, paths and player-local particle weather. Weather uses the SDK ParticleSystem via src/scripts/DistrictWeather.ts. Check the effect binding in code. Do not add another rain mesh or Animator. Use it before commissioning the landmark. Never replace creator work.
Choose setting city (broad street, tall lots), village (trails and small lots) or landscape (natural paths and clearing without buildings), independently of layout avenue (straight streets), switchback (winding trail) or crescent (curved lanes). Use approach near for a subject under 4 m wide. It starts the player beside the subject on the clear pad. Keep the spawn area free. Use framing.secondary for small separate props when clear. Keep the subject and its action together in the starting view. For small subjects use a compact 4 m clearing so nearby details frame them. Use vista for buildings or a long approach. For a ready-made landscape select theme meadow/autumn/snow/spooky/desert/tropical/canyon/volcanic/alien, a border of flowers, ferns, fans, crystals or none, canopy 0–96 trees, and light it with sceneLight. To change the sky or fog include sky:{zenith,horizon,mist,stars} in sceneLight. Choose weather rain/leaves/snow/petals/motes/embers/dust/bubbles/clear and optional weatherColor in #rrggbb and weatherIntensity .05–1 (.5 normal, 1 storm), rise in metres 0–5, radius of the clear plaza 4–9, density .25–1, pond boolean. Omit unused fields. Omit seed for a fresh layout. Supply seed only to reproduce an existing plan. Default footprint 64×64, set width/depth in metres to match the actual land if different. Keep the street legible.
For visible travel, placePrefab builtin:motion-path at the loop center with params pattern orbit or eight, width and depth (full span), lift (vertical amplitude), speed m/s and phase 0–1. Pass its unique name as parent to build_models with at:[0,0,0], collisions:"none" and an animated model facing -Z. Use only for decoration on clear level ground or in open space. Match travel to gait or strokes. Keep gameplay motion authoritative. If an action involves another object, coordinate timing, contact and response, then trace the action in code. A stationary idle alone cannot show pursuit or play.
To design the world yourself add custom:{ground,path,water and rock as #rrggbb (rock shows on steep slopes, leave it out for soft slopes in the ground color), land hills/flat/dunes/ridges/terraces, relief 0–4, rim 0–14 (height of the enclosing slope, 0 for none), textures:{ground,path,rock} from the material library, tinted to your colors but never brighter than the scan (sand #9c8b6e, snow #aeb4c0, floor-tiles #d2cbc2, most others about #7a7060), sky:{zenith,horizon,rim,nadir,clouds:{color,opacity 0–1,speed radians/sec},sun:{color,intensity,visible},mist 0–1,mistColor,stars 0–1,hour 0–24,ambient,brightness 0.2–2}} to the district. ground, path and sky with zenith and horizon are required. Leave textures out for soft painted, light or vivid ground. canopy is the number of spots for tall pieces, 16 by default. setting, layout, approach, density, rise, radius, pond, weather and size still apply. The rest is ignored. Choose sky first. Its colors also light surfaces and the ambient tint scales that light. Mist .15 gives light haze, .4 a soft distance fade, .7 thick fog. mistColor defaults to the horizon. Pick hour for the sun angle and use stars at night. Optionally set sky.sun with color, intensity (1 is normal) or visible (false hides the disc and flare). Keep this one sky for the whole scene. custom builds only the land, paths, sky, weather and spawn, and its result counts the free spots in sites. Right after it commission the whole kit in ONE build_models call, so the writers work in parallel, leaving out any site with no spots, such as lots in setting landscape: 2 or 3 buildings with site:"lots", 1 or 2 tall forms with site:"trees" (whatever grows or stands there, not only trees), one light with site:"lamps", one ground dressing with site:"cover", and the landmark at its coordinates. The editor stands copies on every spot, faces them to the path and sets the footprint. Never write those coordinates yourself. Give style, palette and direction for this world alone: shape language, construction, finishes and colors a stranger would recognize from one piece. Each brief names a silhouette that could not belong to another world. Describe the closest gameplay view. Only set triangle targets requested by the creator.
The result gives landmark:[x,y,z] on the ground. Immediately use build_models with at set to those exact coordinates for the original signature landmark, facing -Z with an accessible approach, any mechanisms and clips. The level trail runs from entryLocal to the landmark origin along +Z. Keep it clear up to the opening. For a raised door, give its height, the foot and landing positions in the same local frame. Use addons.craft ramp or spiralRamp with collisions:"model" to reach a raised landing. Keep rails clear of both ends. Check approach clearance. Add bespoke details, interactions and feedback requested by the creator. Never substitute a prop for the working feature. The landmark is NOT included in the district. Avoid regenerating streets, weather or ground. Reuse existing sources in models/src, including the palette in terrain.js for later additions. To inspect the composition use view from the returned spawn toward landmark at eye height. If a layer fails, keep successes and repair only the missing layers. For weather failure inspect the existing entity and use retry requests in order, applying spawn only after a confirmed attachment.`

type District = ReturnType<typeof districtDirection>

export function modelDesign(design: RecordedDesign | undefined, district: District) {
  if (!district) return design
  return {
    ...design,
    look: [design?.look, district.look].filter(Boolean).join(' '),
    place: design?.place
      ? district.place + '\nUse this gameplay camera and approach for individual pieces, including their readable faces:\n' + design.place
      : district.place
  }
}

export function moduleDesign(design: RecordedDesign | undefined, district: District, colors: SceneStyle) {
  if (!design) return
  let text = design.text
  if (district?.opening) text += '\nFor resets to the start use the applied position and cameraTarget together. world.face is the subject. ' + JSON.stringify(district.opening)
  if (colors.light !== district?.light || colors.surfaces !== district?.surfaces) text += '\n' + environmentBrief(colors)
  return text === design.text ? design : { ...design, text }
}

export function districtDirection(text: string, logger?: { info(message: string): void }) {
  let result: unknown
  // most build results are not a district's, and some are not JSON at all
  try { result = JSON.parse(text) } catch { return }
  // a designed world whose weather or spawn failed still has its ground, and sites to build on
  if (!object(result) || !(result.spawnApplied || object(result.sites)) || !object(result.art)) return
  let plan: ReturnType<typeof planDistrict>
  try {
    plan = planDistrict(result.art)
  } catch (error) {
    // the browser's district art no longer matches the contract: its palette and look stop reaching the writers
    logger?.info('assistant district art unreadable: ' + (error instanceof Error ? error.message : String(error)))
    return
  }
  const { spec, route, arrival, entry, cameraTarget } = plan
  const sites = districtSites(plan, result)
  const opening = result.spawnApplied && spec.map?.subjectSide
    ? { position: { x: arrival.x, y: arrival.height, z: arrival.z }, cameraTarget }
    : undefined
  return {
    sites,
    opening,
    surfaces: spec.custom && districtSurfaces(spec.custom),
    light: spec.custom && districtLight(spec.custom.sky),
    palette: spec.custom ? undefined : { base: spec.wall, trim: spec.trim, accent: spec.tile, metal: spec.metal, light: spec.light },
    look: spec.custom
      ? 'Every piece of this world belongs to its land and shared style.'
      : 'Shared district palette and setting: ' +
        JSON.stringify(spec) +
        '. Match these choices while making this piece distinctive.',
    place: spec.map
      ? 'Keep the game areas and their connecting paths free. Use the planned approach and camera. ' +
        JSON.stringify({ paths: spec.map.paths, spawn: spec.map.spawn, face: spec.map.face, cameraTarget: opening?.cameraTarget })
      : 'The default approach to the district landmark is from -Z. Ground and route in world metres: ' +
      JSON.stringify({ route, arrival, entry }) +
      (entry ? `. At landmark center, the level path enters at LOCAL [0,0,-${spec.radius}] and continues along +Z. Connect the entrance or ramp foot directly to that line. Keep the approach clear.` : '') +
      '. The model origin is local to the requested position.'
  }
}
