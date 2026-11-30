// The assistant's tools on window, for a script that drives the editor the way the assistant does
// instead of clicking through it: the verify skill's capture (.claude/skills/verify/capture.mjs).
// Only on a page opened with ?editorAutomation; nothing is installed otherwise.
import { BROWSER_TOOLS, editorToolDeadlineMs, isEditorTool, type BrowserToolName } from '@dcl-editor/contract'
import type { FileReads } from '@ui/ai/file-tools'
import { log } from '@ui/log'
import { createBrowserTools, type BrowserProject } from '../ai/tools'

export interface Point {
  x: number
  y: number
  z: number
}

export interface EditorAutomation {
  // the scene is attached and paused for editing, so edits can go in
  ready(): boolean
  // one assistant tool call on the open project, after the ones before it; answers the JSON text the assistant would read
  tool(name: string, args: Record<string, unknown>): Promise<string>
  // waits for the build of the project's last changes, so the preview serves them
  flush(): Promise<boolean>
  // what the end of an assistant turn does: leaves a mobile playtest
  finish(): Promise<void>
  // puts the player at `from` with the camera looking at `at`, both in world metres
  aim(from: Point, at: Point): Promise<void>
}

declare global {
  interface Window {
    __dclEditorAutomation?: EditorAutomation
  }
}

export function automationWanted(search: string): boolean {
  return new URLSearchParams(search).has('editorAutomation')
}

function isTool(name: string): name is BrowserToolName {
  return (BROWSER_TOOLS as readonly string[]).includes(name)
}

function finite(point: Point, what: string): number[] {
  const values = [point.x, point.y, point.z]
  if (!values.every((value) => typeof value === 'number' && Number.isFinite(value))) throw new Error(`${what} needs finite x, y and z.`)
  return values
}

// the file tools have no deadline of their own in the assistant's table
const FILE_TOOL_MS = 60_000

export interface AutomationDeps {
  tools(): BrowserProject
  ready(): boolean
  flush(): Promise<boolean>
  // the editor scene's movePlayerTo, given x y z and the camera target's x y z
  move(args: number[]): Promise<unknown>
}

export function createAutomation({ tools, ready, flush, move }: AutomationDeps): EditorAutomation {
  let calls = 0
  // as one conversation: a read_file lets a later edit_file of the same file through
  const reads: FileReads = new Map()
  // one call at a time, as an assistant turn makes them
  let queue: Promise<unknown> = Promise.resolve()

  let readsOf: BrowserProject | null = null

  async function run(name: BrowserToolName, args: Record<string, unknown>): Promise<string> {
    const project = tools()
    // what was read of another project says nothing about this one's files
    if (project !== readsOf) {
      reads.clear()
      readsOf = project
    }
    const ms = (isEditorTool(name) ? editorToolDeadlineMs(name, args) : undefined) ?? FILE_TOOL_MS
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        controller.abort()
        reject(new Error(`${name} did not answer within ${Math.round(ms / 1000)} s.`))
      }, ms)
    })
    const call = { kind: 'call' as const, turnId: 'automation', callId: String(++calls), tool: name, args }
    try {
      return await Promise.race([createBrowserTools(project, reads)(call, controller.signal), late])
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    ready,
    flush,
    tool: (name, args) => {
      if (!isTool(name)) return Promise.reject(new Error(`No assistant tool is called "${name}".`))
      const result = queue.then(() => run(name, args))
      // the caller gets the error; the next call still runs
      queue = result.catch((e: unknown) => log.debug('automation call failed', name, e))
      return result
    },
    finish: async () => {
      await queue
      await tools().turnEnded?.()
    },
    aim: async (from, at) => {
      await move([...finite(from, 'from'), ...finite(at, 'at')])
    }
  }
}
