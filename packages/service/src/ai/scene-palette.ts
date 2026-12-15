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
