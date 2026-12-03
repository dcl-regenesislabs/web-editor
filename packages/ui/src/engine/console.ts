// The console-command transport to the bevy engine: the page that owns the engine
// hands over a line-based console. This module is the single RPC seam between the
// editor UI and the engine.
let transport: ((line: string) => Promise<string>) | null = null

export function setConsoleTransport(send: ((line: string) => Promise<string>) | null): void {
  transport = send
}

// Rust's split_whitespace set, which is how the engine cuts a line into args.
const WHITESPACE = /[\s\u0085]/
const EACH_WHITESPACE = new RegExp(WHITESPACE, 'g')

// The engine re-joins a JSON argument's pieces with single spaces, so a run of
// spaces or a non-breaking space inside a string would not survive the trip.
// Escaped, the argument is one piece.
export function consoleLine(cmd: string, args: string[] = []): string {
  const parts = args.map((arg) => {
    if (!WHITESPACE.test(arg)) return arg
    try {
      return JSON.stringify(JSON.parse(arg)).replace(
        EACH_WHITESPACE,
        (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
      )
    } catch {
      return arg
    }
  })
  return [cmd, ...parts].join(' ')
}

export async function consoleCommand(cmd: string, args: string[] = []): Promise<string> {
  if (transport === null) throw new Error('engine console API not available yet')
  return await transport(consoleLine(cmd, args))
}

export function engineReady(): boolean {
  return transport !== null
}
