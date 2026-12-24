type Design = Record<string, unknown>

// Observe reads in the worker so aliases, destructuring and conditional choices work too.
export function observeDesign(design?: Design) {
  const keys = new Set<string>()
  if (!design) return { design, keys }
  function watch(target: Design, prefix: string): Design {
    function read(key: string | symbol) {
      if (typeof key === 'string' && (prefix || key !== 'settings' || !settings)) keys.add(prefix + key)
    }
    return new Proxy(target, {
      get(obj, key) {
        read(key)
        return !prefix && key === 'settings' && settings ? settings : Reflect.get(obj, key)
      },
      has(obj, key) { keys.add(prefix + String(key)); return Reflect.has(obj, key) },
      getOwnPropertyDescriptor(obj, key) { keys.add(prefix + String(key)); return Reflect.getOwnPropertyDescriptor(obj, key) },
      ownKeys(obj) { keys.add(prefix ? 'settings' : '*'); return Reflect.ownKeys(obj) }
    })
  }
  const raw = design.settings
  const settings = raw && typeof raw === 'object' && !Array.isArray(raw) ? watch(raw as Design, 'settings.') : undefined
  return { design: watch(design, ''), keys }
}

export function designKeys(keys: unknown): string[] {
  if (!Array.isArray(keys) || !keys.length || keys.length > 512 ||
      keys.some(key => typeof key !== 'string' || !/^(course|settings(?:\.[A-Za-z][A-Za-z0-9_]*)?)$/.test(key))) return ['*']
  return keys
}

export function designValues(design: Design, keys: string[]): string {
  const settings = design.settings
  return JSON.stringify(keys.map(key => {
    if (key === '*') return design
    if (!key.startsWith('settings.')) return design[key]
    return settings && typeof settings === 'object' ? Reflect.get(settings, key.slice('settings.'.length)) : undefined
  }))
}
