// File helpers the prefab library and its `~prefab/` alias pass share.
import fs from 'node:fs'
import path from 'node:path'

export const PROJECT_PREFAB_DIR = 'custom'
export const SCRIPT_EXT = /\.(ts|tsx|js|jsx|mjs|cjs)$/i
export const MAX_FILES = 2_000
export const SKIP_DIRS = new Set(['node_modules', '.git', 'bin', 'dist'])

export function safeSegment(name: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name) && !name.includes('..')
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function readJson(file: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function walk(root: string, rel = '', out: string[] = []): string[] {
  let entries: fs.Dirent[]
  try {
    entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true })
  } catch {
    return out
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue
    const child = rel === '' ? entry.name : `${rel}/${entry.name}`
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) walk(root, child, out)
    else if (entry.isFile()) out.push(child)
    if (out.length > MAX_FILES) return out
  }
  return out
}
