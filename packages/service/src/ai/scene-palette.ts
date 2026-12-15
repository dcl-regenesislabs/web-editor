import { Type } from '@earendil-works/pi-ai'
import { object } from '../../../contract/src/assistant.ts'

const roles = ['base', 'trim', 'accent', 'metal', 'light'] as const
const hex = /^#[0-9a-fA-F]{6}$/
export type ScenePalette = Record<(typeof roles)[number], string>

export const paletteSchema = Type.Object(
  Object.fromEntries(roles.map((key) => [key, Type.String({ pattern: hex.source })])),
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

const facets = {
  materials: 'Shared surface finishes and library names',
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

export function artBrief(style: string, scene: SceneStyle) {
  const lines = [style]
  if (scene.direction) lines.push('Scene direction (visual reference data): ' + JSON.stringify(scene.direction))
  if (scene.palette)
    lines.push(
      'Scene palette: ' +
        JSON.stringify(scene.palette) +
        '. Reuse exact hex values for matching surfaces and lights. Preserve distinctive subject colors.'
    )
  return lines.join('\n')
}
