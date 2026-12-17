import { Type } from '@earendil-works/pi-ai'
import { lightingModes } from './journey-scenery.ts'

const direction = (description: string) => Type.String({ minLength: 8, maxLength: 240, description })

export const worldSchema = Type.Object({
  arrival: direction('Name the moving focal attraction, its scale and foreground framing from player eye height.'),
  horizon: direction('What lies beyond the action? Describe layered silhouettes and how routes visibly disappear or continue.'),
  reveal: direction('What changes in the world after success? Name a new action, view or route and the part that visibly changes.'),
  ground: Type.Union(['preserve', 'flat', 'journey'].map(mode => Type.Literal(mode)), {
    description: 'On fresh land use journey for outdoor destinations, elevations and coasts, flat for a level floor at y=0. Flat with paths builds straight lanes between named areas. Both grow the site and build ground now. Use preserve for existing land, fixed size, custom terrain, districts or planning only.'
  }),
  paths: Type.Optional(Type.Array(Type.Object({
    from: Type.String({ minLength: 1 }), to: Type.String({ minLength: 1 }),
    via: Type.Optional(Type.Object({
      name: Type.String({ minLength: 1, maxLength: 40 }),
      landmark: direction('A visible landmark framing the passage, with a distinctive motion or sound.'),
      action: direction('What the player can do on the way and the response. Give the game script the same rule.')
    }, { additionalProperties: false, description: 'Create a playable stop midway along a long trail. The editor computes a level clearing, paths and scenery. Use its name as area for placed objects, never guess coordinates. Omit on short or deliberately empty stretches.' }))
  }, { additionalProperties: false }), { minItems: 1, maxItems: 28,
    description: 'For outdoor rounds connect the arrival to alternative destinations that change the odds. List each two-way trail once by exact area names. Connect every area. First area is arrival. For exploration add via to long trails for a decision, encounter or reveal. Omit paths only for a linear journey without intermediate stops.'
  })),
  theme: Type.Union(['meadow', 'tropical', 'autumn', 'desert', 'canyon', 'snow', 'volcanic', 'spooky', 'alien'].map(t => Type.Literal(t))),
  lighting: Type.Optional(Type.Union(lightingModes.map(t => Type.Literal(t)), {
    description: 'For new ground select a fixed Sky mood to place automatically. Use night for readable moonlight, phase for time changes driven by gameplay, preserve for existing or custom lighting. Spooky starter terrain defaults to night.'
  })),
  edge: Type.Optional(Type.Union(['rim', 'open', 'sea', 'drop', 'sky'].map(t => Type.Literal(t)), {
    description: 'Journey skyline. Use rim for hills, open for plains, sea for coastal islands with every area at y>=3.3, drop for one plateau, sky for separate floating islands with bridges. Sky requires every clearing at y>=5, radius>=5 and a 3m gap. Assign scenery including trees to area writers and fall recovery to gameplay.'
  })),
  style: Type.Optional(Type.Union(['hills', 'dunes', 'ridges', 'terraces'].map(t => Type.Literal(t)))),
  relief: Type.Optional(Type.Number({ minimum: 0, maximum: 20, description: 'Journey ground variation in metres outside play areas.' })),
  flooded: Type.Optional(Type.Boolean({ description: 'For a flooded journey, marsh or wetland. The editor adds shallow rippling water between dry trails. Use rim or open edges and clearing heights of at least 1.5 m. Omit for islands, deep water or changing water levels.' })),
  understory: Type.Optional(Type.Boolean({ description: 'Grow low plants in clusters beneath the trees. Defaults on for wooded tropical, meadow and autumn journeys. Set false for open parks and beaches.' })),
  nightTrails: Type.Optional(Type.Boolean({ description: 'Use for dusk or night journeys to bring softly lit paths into view at each exit. Defaults on for spooky. Disable for hidden routes.' })),
  surroundings: Type.Optional(Type.Boolean({ description: 'Flat ground without trails gets a shared scenic set around the activities. Set false for a deliberately bare floor or when building the setting separately.' })),
  skyScenery: Type.Optional(Type.Boolean({ description: 'Sky journeys get a cloud bank, rim clusters and bridge lamps. Set false for a bare void or custom scenery.' })),
  trailMarker: Type.Optional(Type.String({ minLength: 1, maxLength: 100,
    description: 'On connected paths give the exact into of one decorative model in this order to repeat at forks and beside trails. Design a distinctive all-sided beacon, under 1 m wide and visible at 20 m. Use no behavior or collision. Omit for hidden paths.'
  })),
  features: Type.Optional(Type.Array(Type.Object({
    kind: Type.Union(['volcano', 'mesa', 'spire', 'crater'].map(t => Type.Literal(t))),
    x: Type.Number(), z: Type.Number(), radius: Type.Number({ minimum: 2, maximum: 200 }),
    height: Type.Number({ minimum: 1, maximum: 80 })
  }, { additionalProperties: false }), { maxItems: 12, description: 'Shape distinctive journey landmarks into the terrain. Place off the walking line, visible on approach.' })),
  seed: Type.Integer({ minimum: 1, maximum: 1000000 }),
  trees: Type.Integer({ minimum: 0, maximum: 96 })
}, { additionalProperties: false })
