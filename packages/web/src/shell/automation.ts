// The assistant's tools on window, for a script that drives the editor the way the assistant does
// instead of clicking through it: the verify skill's capture (.claude/skills/verify/capture.mjs).
// Only on a page opened with ?editorAutomation; nothing is installed otherwise.
import { BROWSER_TOOLS, type BrowserToolName } from '@dcl-editor/contract'
import { createBrowserTools, type BrowserProject } from '../ai/tools'

export interface Point {
  x: number
  y: number
  z: number
}

export interface EditorAutomation {
  // the scene is attached and paused for editing, so edits can go in
  ready(): boolean
  // one assistant tool call on the open project; answers the JSON text the assistant would read
  tool(name: string, args: Record<string, unknown>): Promise<string>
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

export interface AutomationDeps {
  tools(): BrowserProject
  ready(): boolean
  // the editor scene's movePlayerTo, given x y z and the camera target's x y z
  move(args: number[]): Promise<unknown>
}

export function createAutomation({ tools, ready, move }: AutomationDeps): EditorAutomation {
  let calls = 0
  return {
    ready,
    tool: (name, args) => {
      if (!isTool(name)) return Promise.reject(new Error(`No assistant tool is called "${name}".`))
      const call = { kind: 'call' as const, turnId: 'automation', callId: String(++calls), tool: name, args }
      return createBrowserTools(tools())(call, new AbortController().signal)
    },
    aim: async (from, at) => {
      await move([...finite(from, 'from'), ...finite(at, 'at')])
    }
  }
}
