// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { MeshStandardMaterial } from 'three'
import recipes from '../packages/kit/model-recipes.json'
import { generateRecipe } from '../packages/ui/src/three/recipes/recipe.js'
import { seconds } from '../packages/ui/src/three/recipes/generators.js'
import { inspectModel } from '../packages/ui/src/model-info.ts'

// happy-dom has no texture encoder. Exercise geometry and animation through the real exporter.
vi.mock('../packages/ui/src/three/craft-material.ts', async original => ({
  ...await original(),
  finishes: () => color => new MeshStandardMaterial({ color })
}))

it.each(recipes)('exports meshes and animation for $slug', async recipe => {
  const { bytes, clips } = await generateRecipe({ ...recipe, seed: 438 })
  const info = inspectModel(bytes)
  expect(info.triangles).toBeGreaterThan(0)
  expect(info.externalResources).toEqual([])
  expect(info.animations).toEqual(clips)
  if (seconds[recipe.model]) expect(clips.length).toBeGreaterThan(0)
  for (const track of info.clipDetails) {
    expect(track.tracks).toBeGreaterThan(0)
    expect(track.keyframes).toBeGreaterThan(1)
  }
})
