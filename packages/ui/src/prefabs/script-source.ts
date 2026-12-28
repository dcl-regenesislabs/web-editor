// A script's text prepared for matching: comments blanked out, and the offsets
// that sit inside a string literal marked.
//
// It exists so a chip is never derived from prose. A kit script documents its own
// imports in a comment block, and a doc string can hold a whole example call —
// `'call spawner.pool(this.zombie, "server") from start()'` — which must not make
// a prefab server-owned. String CONTENTS survive, because a real call's mode and
// a literal prefab id live in them, so the caller checks the mask instead.
//
// Offsets are preserved: a comment becomes spaces (newlines kept), never nothing,
// so `code`, `inString` and the original text all index the same positions.
//
// Pure: text in, text + mask out. `vendoring.ts` has its own comment stripper for
// import specifiers, which does not need offsets and cannot use this one.

export interface ScriptSource {
  /** the text with comment characters replaced by spaces */
  code: string
  /** 1 where that offset is inside a string literal's contents */
  inString: Uint8Array
}

export function scanScriptSource(text: string): ScriptSource {
  const out: string[] = []
  const inString = new Uint8Array(text.length)
  let i = 0
  while (i < text.length) {
    const c = text[i]
    if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') {
        out.push(' ')
        i++
      }
      continue
    }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2)
      const stop = end < 0 ? text.length : end + 2
      while (i < stop) {
        out.push(text[i] === '\n' ? '\n' : ' ')
        i++
      }
      continue
    }
    if (c === '"' || c === "'" || c === '`') {
      out.push(c)
      i++
      while (i < text.length) {
        if (text[i] === '\\') {
          inString[i] = 1
          inString[i + 1] = 1
          out.push(text[i], text[i + 1] ?? '')
          i += 2
          continue
        }
        const closing = text[i] === c
        inString[i] = closing ? 0 : 1
        out.push(text[i])
        i++
        if (closing) break
      }
      continue
    }
    out.push(c)
    i++
  }
  return { code: out.join(''), inString }
}

// matched part by part: one pattern spanning a whole import backtracks for seconds over a long run of spaces, and the
// editor runs this over every script on its main thread
const IMPORT_PART = /import\s|;|\sfrom\s*['"]([^'"]+)['"]/g
const IDENTIFIER = '[\\p{ID_Start}$_][\\p{ID_Continue}$]*'
const SPECIFIER = new RegExp(`^\\s*(type\\s+)?(${IDENTIFIER})(?:\\s+as\\s+(${IDENTIFIER}))?\\s*$`, 'u')

export interface ScriptImport {
  clause: string
  path: string
  /** where its `import` starts */
  at: number
}

/** Each import's clause with the path it names: it runs to the first `from '<path>'` after it, unless a `;` ends it. */
export function importsOf(code: string): ScriptImport[] {
  const out: ScriptImport[] = []
  let at = -1
  for (const part of code.matchAll(IMPORT_PART)) {
    const [token, path] = part
    if (token === ';') {
      at = -1
    } else if (path === undefined) {
      if (at < 0) at = part.index
    } else if (at >= 0) {
      out.push({ clause: code.slice(at + 'import'.length, part.index).trim(), path, at })
      at = -1
    }
  }
  return out
}

/** `{ a, b as c }` → the imported/local pairs, type-only entries dropped. Only real identifiers: callers build patterns from them. */
export function namedImports(clause: string): Array<[imported: string, local: string]> {
  // read by index: a pattern for `{...}` is retried from every `{`, which is quadratic on a clause of them
  const open = clause.indexOf('{')
  const close = open < 0 ? -1 : clause.indexOf('}', open)
  if (close < 0) return []
  return clause.slice(open + 1, close).split(',').flatMap((entry): Array<[string, string]> => {
    const [, type, imported, local = imported] = SPECIFIER.exec(entry) ?? []
    return type !== undefined || imported === undefined ? [] : [[imported, local]]
  })
}

/** An identifier as pattern source. */
export function escapeName(name: string): string {
  return name.replace(/\$/g, '\\$')
}

/** Every `this.<name>` the script reads in code — never one written in prose. */
export function paramMentions(source: ScriptSource): string[] {
  const names: string[] = []
  for (const m of source.code.matchAll(/this\.(\w+)/g)) {
    const at = m.index ?? 0
    if (source.inString[at] === 1) continue
    if (!names.includes(m[1])) names.push(m[1])
  }
  return names
}
