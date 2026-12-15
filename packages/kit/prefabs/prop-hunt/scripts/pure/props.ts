// The props this prefab ships: what hiders turn into when `disguises` is left empty,
// and the decoys placed with it. Paths are relative to the prefab folder.
export interface ShippedProp {
  name: string
  model: string
  thumb: string
}

function shipped(name: string, slug: string, thumb = true): ShippedProp {
  return { name, model: `props/${slug}/${slug}.glb`, thumb: thumb ? `props/${slug}/thumb.png` : '' }
}

export const SHIPPED_PROPS: readonly ShippedProp[] = [
  shipped('Chair', 'chair'),
  shipped('Clay Pot', 'clay-pot'),
  shipped('Fern Pot', 'fern-pot'),
  shipped('Cardboard Box', 'cardboard-box', false),
  shipped('Lamp Post', 'lamp-post'),
  shipped('Bird Fountain', 'bird-fountain'),
  shipped('Blue Bicycle', 'blue-bicycle'),
  shipped('Red Bicycle', 'red-bicycle'),
  shipped('Umbrella Table', 'umbrella-table')
]

export function shippedProp(name: string): ShippedProp | null {
  const wanted = name.trim().toLowerCase()
  return SHIPPED_PROPS.find((prop) => prop.name.toLowerCase() === wanted) ?? null
}

/** The looks a match offers: the names the creator listed, or every shipped prop. */
export function disguiseNames(listed: readonly string[]): string[] {
  return listed.length > 0 ? [...listed] : SHIPPED_PROPS.map((prop) => prop.name)
}
