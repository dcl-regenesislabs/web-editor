import { object } from '../../../contract/src/assistant.ts'
import { planDistrict } from '../../../contract/src/district.ts'

export const DISTRICT_RULE = `World composition for fresh landscapes and settlements, including non-game scenes:
Start with ONE standalone scene_request {type:"buildModel",into:"Terrain",district:{setting,layout,border,canopy,approach,seed,theme,facade,roof,window,weather,wall,trim,tile,metal,light,rise,radius,density,pond}}. Use this for the complete surroundings on untouched card terrain. This replaces the blank meadow, sets spawn facing a reserved landmark clearing and builds detailed, textured streets, buildings, lanterns, landscape and player-local particle weather. Rain, snow and leaves use the SDK ParticleSystem via src/scripts/DistrictWeather.ts. Check the effect binding in code. Do not add another rain mesh or Animator. Use it before commissioning the landmark. Never replace creator work. Keep custom planned routes with planned terrain instead.
Choose setting city (paved streets and multi-storey blocks), village (trails and cottages) or landscape (natural paths and clearing without buildings or street furniture), independently of layout avenue (straight streets), switchback (winding trail) or crescent (curved lanes). Use approach near for a subject under 4 m wide. It starts the player beside the subject on the clear pad. Keep the spawn area free. Use framing.secondary for small separate props when clear. Keep the subject and its action together in the starting view. For small subjects use a compact 4 m clearing so nearby details frame them. Use vista for buildings or a long approach. Select a border of flowers, ferns, fans, crystals or none, canopy 0–96 trees and density .25–1. Match wall, trim, tile, metal and light to the theme. Fans and crystals pick up those colors. Omit seed for a fresh layout. Supply seed only to reproduce an existing plan. Theme meadow/autumn/snow/spooky/desert/tropical/canyon/volcanic/alien. Independently mix facade brick/timber/plaster, roof mansard/gable/swept/dome, window arch/lattice/bay, weather rain/leaves/snow/clear. Use dome for circular towers with ribbed shells and radial windows in organic, fantastical or futuristic settlements. Choose canopy 0 and use custom plant forms where trees would look out of place. Set wall/trim/tile/metal/light as #rrggbb tints, bright wall on scanned brick. Choose rise in metres 0–5, radius of the clear plaza 4–9, density .25–1, pond boolean. Omit unused fields. Default footprint 64×64, set width/depth in metres to match the actual land if different. Use one Sky prefab for lighting. Choose dusk and cool ambient light in rain, snow mood in snow, or match the requested time. Keep the street legible.
For visible travel, placePrefab builtin:motion-path at the loop center with params pattern orbit or eight, width and depth (full span), lift (vertical amplitude), speed m/s and phase 0–1. Pass its unique name as parent to build_models with at:[0,0,0], collisions:"none" and an animated model facing -Z. Use only for decoration on clear level ground or in open space. Match travel to gait or strokes. Keep gameplay motion authoritative. If an action involves another object, coordinate timing, contact and response, then trace the action in code. A stationary idle alone cannot show pursuit or play.
The result gives landmark:[x,y,z] on the ground. Immediately use build_models with at set to those exact coordinates for the original signature landmark, facing -Z with an accessible approach, any mechanisms and clips. The level trail runs from entryLocal to the landmark origin along +Z. Keep it clear up to the opening. For a raised door, give its height, the foot and landing positions in the same local frame. Use addons.craft ramp or spiralRamp with collisions:"model" to reach a raised landing. Keep rails clear of both ends. Check approach clearance. Add bespoke details, interactions and feedback requested by the creator. Never substitute a prop for the working feature. The landmark is NOT included in the district. Avoid regenerating streets, weather or ground. Reuse existing sources in models/src, including the palette in terrain.js for later additions. To inspect the composition use view from the returned spawn toward landmark at eye height. If a layer fails, keep successes and repair only the missing layers. For weather failure inspect the existing entity and use retry requests in order, applying spawn only after a confirmed attachment.`

export function districtDirection(text: string, logger?: { info(message: string): void }) {
  let result: unknown
  // most build results are not a district's, and some are not JSON at all
  try { result = JSON.parse(text) } catch { return }
  if (!object(result) || !result.spawnApplied || !object(result.art)) return
  let plan: ReturnType<typeof planDistrict>
  try {
    plan = planDistrict(result.art)
  } catch (error) {
    // the browser's district art no longer matches the contract: its palette and look stop reaching the writers
    logger?.info('assistant district art unreadable: ' + (error instanceof Error ? error.message : String(error)))
    return
  }
  const { spec, route, arrival, entry } = plan
  return {
    palette: { base: spec.wall, trim: spec.trim, accent: spec.tile, metal: spec.metal, light: spec.light },
    look:
      'Shared district palette and setting: ' +
      JSON.stringify(spec) +
      '. Match these choices while making this piece distinctive.',
    place:
      'The default approach to the district landmark is from -Z. Ground and route in world metres: ' +
      JSON.stringify({ route, arrival, entry }) +
      (entry ? `. At landmark center, the level path enters at LOCAL [0,0,-${spec.radius}] and continues along +Z. Connect the entrance or ramp foot directly to that line. Keep the approach clear.` : '') +
      '. The model origin is local to the requested position.'
  }
}
