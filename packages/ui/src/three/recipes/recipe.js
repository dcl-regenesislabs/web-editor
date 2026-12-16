import { generators, seconds } from './generators.js'
import { draw } from './draw.js'

const palettes = {
  harbor: ['#bd4431', '#fbd069', '#0b7881', '#f5d496', '#70dabe', '#2763ad'],
  citadel: ['#017986', '#ffc978', '#1d3848', '#395364', '#ce807b', '#152252'],
  catacombs: ['#d32aaa', '#4bfde0', '#23203e', '#46445a', '#9d42a8', '#100c33']
}

export async function generateRecipe({ model, style, seed }) {
  if (!Object.hasOwn(generators, model) || !Object.hasOwn(palettes, style) || !Number.isInteger(seed))
    throw Error('Unknown prefab recipe')
  const plan = { seed, biome: style, palette: palettes[style] }
  const part = draw(plan, model)
  generators[model](part, plan)
  return part.finish(seconds[model])
}
