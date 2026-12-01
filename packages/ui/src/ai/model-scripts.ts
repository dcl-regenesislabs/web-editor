export function modelScriptExclusion(current: string): string {
  for (const line of current.split('\n').reverse()) {
    const rule = line.trimEnd()
    if (rule === 'models/src/') return current
    if (rule.startsWith('!')) break
  }
  return `${current}${current === '' || current.endsWith('\n') ? '' : '\n'}models/src/\n`
}
