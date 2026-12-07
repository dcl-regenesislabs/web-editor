// `/scene_logs` changed shape twice in December 2026, and every reader in the
// editor (Play's game-life strip, the assistant's probe and build check, the Logs
// drawer) parses the older one: `[<time>] Log: <text>`, `[<time>] SceneError: <text>`.
//
// - dcl-one 34368eba2 reads the logs from a cursor: a `latestSeq=… dropped=…`
//   header, then `<seq> [<time>] [scene] info|error <text>`, continuation lines
//   indented by four spaces.
// - dcl-one 0b50b23dc runs scenes in a wasm guest whose console quotes every string
//   it is given, as the native runtime always did: `console.log('a', 2)` reads
//   `LOG "a" 2`, so a JSON payload in a string arrives escaped.
//
// The reply is put back in the older shape, so engines on either side of the
// change read the same. An older reply passes through untouched. The host's
// scene server console (`previewServerLogs`) carries the same quoted messages.
// A message is unquoted whole or not at all: one value outside what the guest
// prints (a Symbol, a class with no plain name) leaves its line escaped. That
// is deliberate, since free text from an older runtime must keep its quotes,
// and the lines the editor parses (game-life, the probe) are single strings.

const HEADER = /^latestSeq=\d+ dropped=\d+ source=\S+(?: omitted=\d+)?$/
const LINE = /^\d+ \[(\d+(?:\.\d+)?)\] \[(?:scene|client:[^\]]+)\] (trace|debug|info|warn|error) ([\s\S]*)$/
const CONTINUATION = '    '
const VERB = /^(LOG|INFO|DEBUG|TRACE|WARN|ERROR) /
// what the guest prints for a value that is not a string, an object or an array
const WORD = /^(?:-?(?:\d[\w.+-]*|Infinity|NaN)|true|false|null|undefined|\[Function\])$/
const NAME = /^[A-Za-z_$][\w$]*$|^Array\(\d+\)$/

// the index just past the string literal opening at `start`, or -1
function stringEnd(text: string, start: number): number {
  for (let i = start + 1; i < text.length; i++) {
    if (text[i] === '\\') i++
    else if (text[i] === '"') return i + 1
  }
  return -1
}

// the index just past the bracketed value opening at `start` (`{` or `[`), or -1
function bracketEnd(text: string, start: number): number {
  let depth = 0
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (c === '"') {
      const end = stringEnd(text, i)
      if (end === -1) return -1
      i = end - 1
    } else if (c === '{' || c === '[') depth++
    else if (c === '}' || c === ']') {
      depth--
      if (depth === 0) return i + 1
    }
  }
  return -1
}

/**
 * The guest's rendering of a console call with its top-level strings unquoted,
 * as the browser runtime printed them; null when the text is not one, which
 * leaves free text that merely holds a quote as it was.
 */
export function unquoteGuestValues(text: string): string | null {
  const out: string[] = []
  let i = 0
  while (i < text.length) {
    let end: number
    if (text[i] === '"') {
      end = stringEnd(text, i)
      if (end === -1) return null
      try {
        out.push(JSON.parse(text.slice(i, end)) as string)
      } catch {
        return null
      }
    } else {
      const space = text.indexOf(' ', i)
      const word = text.slice(i, space === -1 ? text.length : space)
      if (text[i] === '[' && word !== '[Function]') {
        end = bracketEnd(text, i)
      } else if (NAME.test(word) && (text[space + 1] === '{' || text[space + 1] === '[')) {
        end = bracketEnd(text, space + 1)
      } else if (WORD.test(word)) {
        end = i + word.length
      } else return null
      if (end === -1) return null
      out.push(text.slice(i, end))
    }
    if (end < text.length && text[end] !== ' ') return null
    i = end + 1
  }
  return out.join(' ')
}

/** One console message (`LOG "a" 2`) as the browser runtime printed it (`LOG a 2`). */
export function legacyLogText(text: string): string {
  const verb = VERB.exec(text)
  if (verb === null) return text
  const values = unquoteGuestValues(text.slice(verb[0].length))
  return values === null ? text : verb[0] + values
}

/** A `/scene_logs` reply in the shape the editor reads: `[<time>] Log: <text>`. */
export function legacySceneLogs(reply: string): string {
  const lines = reply.split('\n')
  if (!lines.some((line) => HEADER.test(line) || LINE.test(line))) return reply
  const out: string[] = []
  let open: { time: string; level: string; text: string } | null = null
  const close = (): void => {
    if (open === null) return
    out.push(`[${open.time}] ${open.level}: ${legacyLogText(open.text)}`)
    open = null
  }
  for (const line of lines) {
    if (HEADER.test(line)) continue
    const m = LINE.exec(line)
    if (m !== null) {
      close()
      open = { time: m[1], level: m[2] === 'error' ? 'SceneError' : 'Log', text: m[3] }
    } else if (open !== null && line.startsWith(CONTINUATION)) {
      open.text += '\n' + line.slice(CONTINUATION.length)
    } else {
      close()
      out.push(line)
    }
  }
  close()
  return out.join('\n')
}
