// Bevy's procedural sky decodes sRGB in its shader. Fog and lighting take linear RGB.
export function rgb(hex: string, space: 'srgb' | 'linear') {
  const channel = (start: number) => {
    const v = parseInt(hex.slice(start, start + 2), 16) / 255
    if (space === 'srgb') return v
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return { r: channel(1), g: channel(3), b: channel(5) }
}

export function fogDensity(mist: number) {
  return mist * (0.025 + 0.095 * mist)
}
