type Design = Record<string, unknown>

// Observe reads in the worker so aliases, destructuring and conditional choices work too.
export function observeDesign(design?: Design) {
  const keys = new Set<string>()
  if (!design) return { design, keys }
  const groups = new Map<string, Design>()
  function watch(target: Design, prefix: string): Design {
    function read(key: string | symbol) {
      if (typeof key === 'string' && (prefix || !groups.has(key))) keys.add(prefix + key)
    }
    return new Proxy(target, {
      get(obj, key) {
        read(key)
        return !prefix && typeof key === 'string' && groups.has(key) ? groups.get(key) : Reflect.get(obj, key)
      },
      has(obj, key) { keys.add(prefix + String(key)); return Reflect.has(obj, key) },
      getOwnPropertyDescriptor(obj, key) { keys.add(prefix + String(key)); return Reflect.getOwnPropertyDescriptor(obj, key) },
      ownKeys(obj) { keys.add(prefix ? prefix.slice(0, -1) : '*'); return Reflect.ownKeys(obj) }
    })
  }
  for (const key of ['settings', 'finishes', 'controls', 'strokes']) {
    const raw = design[key]
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) groups.set(key, watch(raw as Design, key + '.'))
  }
  return { design: watch(design, ''), keys }
}

export function designKeys(keys: unknown): string[] {
  if (!Array.isArray(keys) || !keys.length || keys.length > 512 ||
      keys.some(key => typeof key !== 'string' || !/^(course|(?:settings|finishes|controls|strokes)(?:\.[\w-]+)?)$/.test(key))) return ['*']
  return keys
}

export function designValues(design: Design, keys: string[]): string {
  return JSON.stringify(keys.map(key => {
    if (key === '*') return design
    const [group, field] = key.split('.')
    const values = design[group]
    if (!field) return values
    return values && typeof values === 'object' ? Reflect.get(values, field) : undefined
  }))
}
