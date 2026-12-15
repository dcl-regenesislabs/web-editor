import { parse } from '@babel/parser'
import { SPAWNABLES_HEADER } from './codegen'

export function registeredPrefabIds(source: string | undefined): Set<string> | undefined {
  if (!source?.startsWith(SPAWNABLES_HEADER)) return undefined
  try {
    const { program } = parse(source, { sourceType: 'module', plugins: ['typescript'] })
    for (const statement of program.body) {
      if (statement.type !== 'VariableDeclaration') continue
      const snapshots = statement.declarations.find(d => d.id.type === 'Identifier' && d.id.name === 'SNAPSHOTS')?.init
      if (snapshots?.type !== 'ArrayExpression') continue
      const ids = new Set<string>()
      for (const snapshot of snapshots.elements) {
        if (snapshot?.type !== 'ObjectExpression') return undefined
        const entry = snapshot.properties.find(p => p.type === 'ObjectProperty' && p.key.type === 'Identifier' && p.key.name === 'prefab')
        if (entry?.type !== 'ObjectProperty' || entry.value.type !== 'StringLiteral') return undefined
        ids.add(entry.value.value)
      }
      return ids
    }
  } catch {
    // the compiler reports syntax errors
  }
  return undefined
}
