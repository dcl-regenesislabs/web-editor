import { generateRecipe } from './recipe.js'

self.onmessage = async ({ data }) => {
  try {
    const { bytes, clips } = await generateRecipe(data)
    self.postMessage({ bytes, clips }, [bytes.buffer])
  } catch (e) {
    self.postMessage({ error: String(e) })
  }
}
