import type { ScriptParam } from '../script/parser'

// Only advertise complete choices. A shortened enum could hide the value the caller needs.
export function prefabOptions(layouts: (Record<string, ScriptParam> | undefined)[]): Record<string, string[]> | undefined {
  const entries = new Map<string, string[]>()
  const seen = new Set<string>()
  let budget = 512
  for (const params of layouts) {
    for (const [name, param] of Object.entries(params ?? {})) {
      if (seen.has(name)) {
        entries.delete(name)
        continue
      }
      seen.add(name)
      if (param?.type !== 'enum' || !Array.isArray(param.options) || !param.options.length ||
        !param.options.every(value => typeof value === 'string')) continue
      const size = JSON.stringify({ [name]: param.options }).length
      if (size > budget) continue
      budget -= size
      entries.set(name, param.options)
    }
  }
  return entries.size ? Object.fromEntries(entries) : undefined
}
