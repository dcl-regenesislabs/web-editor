const now = performance.now.bind(performance)
let elapsed = 0
let active = false

export function measureSurface<A extends unknown[], R>(paint: (...args: A) => R) {
  return (...args: A): R => {
    if (active) return paint(...args)
    const start = now()
    active = true
    try {
      return paint(...args)
    } finally {
      elapsed += now() - start
      active = false
    }
  }
}

export const surfaceTime = () => elapsed
