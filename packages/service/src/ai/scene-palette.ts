import { Type, type Static } from 'typebox'
import { FINISHES, LIBRARY } from '../../../contract/src/model-finishes.ts'
import { object } from '../../../contract/src/assistant.ts'
import { districtSurfaces, sceneLight, sceneSky, type DistrictSurfaces, type SceneLight, type SceneSky } from '../../../contract/src/district.ts'

const roles = ['base', 'trim', 'accent', 'metal', 'light'] as const
const hex = /^#[0-9a-fA-F]{6}$/
const tint = Type.String({ pattern: hex.source })

export const finishesSchema = Type.Record(Type.String(), Type.Union([
  Type.Object({
    kind: Type.Union(Object.keys(FINISHES).map(name => Type.Literal(name))),
    color: tint, accent: Type.Optional(tint)
  }, { additionalProperties: false }),
  Type.Object({
    scan: Type.Union(LIBRARY.map(name => Type.Literal(name))),
    color: Type.Optional(tint)
  }, { additionalProperties: false })
]), { description: 'Name recurring surfaces once using simple keys. Use a scan for real grain (color multiplies it) or a kind with #rrggbb color and optional patterned accent.' })
export type ScenePalette = Record<(typeof roles)[number], string>

export const paletteSchema = Type.Object(
  Object.fromEntries(roles.map((key) => [key, tint])),
  {
    additionalProperties: false,
    description: 'Shared #rrggbb colors for related assets. Set once per scene, override for a new art direction.'
  }
)

export function readPalette(value: unknown): ScenePalette | undefined {
  if (!object(value)) return
  const colors: Partial<ScenePalette> = {}
  for (const key of roles) {
    const color = value[key]
    if (typeof color !== 'string' || !hex.test(color)) return
    colors[key] = color
  }
  return colors as ScenePalette
}

export const modelView = Type.Object({
  role: Type.Optional(Type.Union([
    Type.Literal('focal'), Type.Literal('interactive'), Type.Literal('support'), Type.Literal('background')
  ], { description: 'Visual priority in play. Focal draws attention, interactive shows how to act, support gives context, background frames the scene.' })),
  view: Type.Union([Type.Literal('close'), Type.Literal('play'), Type.Literal('distant')], {
    description: 'Closest intended view of any copy. Use close for inspection or handheld items, play for normal gameplay, distant for small shapes on screen.'
  })
})
export type ModelView = Partial<Static<typeof modelView>>

export const visualBrief: Record<NonNullable<ModelView['role']>, string> = {
  focal: 'Give the subject a distinctive silhouette and one characteristic material transition visible in play.',
  interactive: 'Make the contact surface, moving parts and state changes easy to distinguish.',
  support: 'Echo the focal shapes and finishes. Keep contrast and ornament secondary.',
  background: 'Frame the play space with distinct silhouettes at different depths. Group small details on a shared painted tile.'
}

export function modelViewFor(spec: ModelView & { site?: string }, planned: Record<string, unknown> | undefined, interactive: boolean): ModelView {
  const requested = spec.role ?? planned?.role
  let role: ModelView['role']
  if (requested === 'focal') role = 'focal'
  else if (interactive || requested === 'interactive') role = 'interactive'
  else if (requested === 'background') role = 'background'
  else if (requested === 'support' || planned?.surroundings || spec.site) role = 'support'
  const view = spec.view ?? planned?.view
  return { role, view: view === 'close' || view === 'play' || view === 'distant' ? view : undefined }
}

const facets = {
  reference: 'A physical observation shared by the kit. Describe how real examples are built, grow or age at this scale.',
  materials: 'Recurring finishes with exact palette hex and material name. Give tile size in metres for repeated patterns.',
  forms: 'Shape language and proportions in metres',
  lighting: 'Key direction, ambient color, weather and time',
  surfaces: 'Texture scale and detail at player distance',
  motifs: 'Recurring trim, silhouettes or ornament',
  motion: 'Environmental rhythm, wind direction and moving accents'
}
export type ArtDirection = Partial<Record<keyof typeof facets, string>>
export interface SceneStyle {
  palette?: ScenePalette
  direction?: ArtDirection
  surfaces?: DistrictSurfaces
  light?: SceneLight & { sky?: SceneSky }
}

export function updateEnvironment(style: SceneStyle, fields: unknown) {
  if (!object(fields)) return
  try {
    if (fields.surfaces !== undefined) style.surfaces = districtSurfaces(fields.surfaces)
    const light = fields.light
    if (!object(light) || light.hour === undefined || light.ambient === undefined || light.brightness === undefined) return
    const previous = style.light?.sky
    const sky = light.sky === undefined ? previous : sceneSky(light.sky)
    // Replacing the sky resets its gradients, but the native Sun is patched independently.
    if (sky && previous?.sun && sky !== previous) sky.sun = { ...previous.sun, ...sky.sun }
    style.light = { ...sceneLight(light), sky }
    if (style.direction?.lighting) style.direction = readDirection({ ...style.direction, lighting: undefined })
  } catch { /* Ignore invalid scene metadata from earlier editor versions. */ }
}

export const directionSchema = Type.Object(
  Object.fromEntries(
    Object.entries(facets).map(([key, description]) => [
      key,
      Type.Optional(Type.String({ description, minLength: 1, maxLength: 180 }))
    ])
  ),
  {
    additionalProperties: false,
    description:
      'Set shared art direction once before the first models. Later batches inherit it. Supply a new direction to change themes.'
  }
)

export function readDirection(value: unknown): ArtDirection | undefined {
  if (!object(value) || Array.isArray(value)) return
  const result: ArtDirection = {}
  for (const key of Object.keys(facets) as (keyof typeof facets)[]) {
    const part = value[key]
    if (part === undefined) continue
    if (typeof part !== 'string' || !part.trim() || part.length > 180) return
    result[key] = part.trim()
  }
  return Object.keys(result).length ? result : undefined
}

export function environmentBrief({ surfaces, light }: SceneStyle) {
  if (!surfaces && !light) return ''
  return 'Match the current scene even when the original design describes an earlier mood. ' +
    JSON.stringify({ surfaces, light })
}

export function artBrief(style: string, scene: SceneStyle) {
  const lines = [style]
  if (scene.direction) lines.push('Scene direction (visual reference data): ' + JSON.stringify(scene.direction))
  if (scene.palette)
    lines.push(
      'Scene palette: ' +
        JSON.stringify(scene.palette) +
        '. Reuse exact hex values for matching surfaces and lights. Preserve distinctive subject colors.'
    )
  const environment = environmentBrief(scene)
  if (environment) lines.push(environment)
  return lines.join('\n')
}
