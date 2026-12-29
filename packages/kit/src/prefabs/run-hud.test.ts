import { beforeEach, expect, it, vi } from 'vitest'
import { createUiTheme } from '../../runtime-modules/pure/uiTheme'
import { mountRunHud, type RunHudProps } from '../../runtime-modules/gameHud'

const host = vi.hoisted(() => ({
  mobile: false,
  items: [] as Array<{ slot: string; render: () => unknown; open?: () => boolean }>
}))
vi.mock('@dcl/sdk/ecs', () => ({ engine: { addSystem: () => {}, removeSystem: () => {} } }))
vi.mock('@dcl/sdk/network', () => ({ isServer: () => false }))
vi.mock('@dcl/sdk/platform', () => ({ isMobile: () => host.mobile }))
vi.mock('~runtime/uiTheme', () => ({ sceneUiTheme: () => createUiTheme(), sceneUiShape: () => ({ corner: 1, outline: 0, speed: 1 }), hasSceneUiTheme: () => false, bindUiTheme: () => {} }))
vi.mock('~runtime/hudLayout', () => ({
  HUD_COLUMN_WIDTH: 360, HUD_NOTICE_WIDTH: 520, HUD_GAP: 12, controlsHint: () => 'Move with WASD', markFixedWidthWindow: () => {},
  addHudItem: (slot: string, render: () => unknown, options?: { open?: () => boolean }) => {
    host.items.push({ slot, render, open: options?.open })
    return () => {}
  }
}))
vi.mock('@dcl/sdk/react-ecs', () => ({
  default: {
    createElement: (type: unknown, props: object | null, ...children: unknown[]) => ({ type, props: { ...props, ...(children.length ? { children } : {}) } }),
    useState: (value: unknown) => [value, () => {}]
  },
  UiEntity: (props: unknown) => ({ type: 'entity', props }),
  Label: (props: unknown) => ({ type: 'label', props })
}))

interface NodeProps {
  value?: string
  fontSize?: number
  uiTransform?: { elementId?: string; height?: number; width?: number; pointerFilter?: string }
  onMouseDown?: () => void
  children?: unknown
}

function nodes(element: unknown): NodeProps[] {
  if (Array.isArray(element)) return element.flatMap(nodes)
  if (element === null || typeof element !== 'object') return []
  const { type, props } = element as { type: unknown; props: NodeProps }
  if (typeof type === 'function') return nodes(type(props))
  return [props, ...nodes(props.children)]
}

function draw(run: RunHudProps): NodeProps[] {
  mountRunHud(() => run)
  return host.items.filter(item => item.slot !== 'modal' || item.open?.()).flatMap(item => nodes(item.render()))
}

function readable(nodes: NodeProps[]): void {
  const content = nodes.filter(node => node.value || node.onMouseDown)
  expect(content.length).toBeGreaterThan(5)
  const ids = content.map(node => node.uiTransform?.elementId)
  expect(ids.every(id => typeof id === 'string' && id.length > 0)).toBe(true)
  expect(new Set(ids).size).toBe(ids.length)
  if (host.mobile) {
    for (const node of content) {
      if (node.value) expect(node.fontSize, node.value).toBeGreaterThanOrEqual(20)
      if (node.onMouseDown) expect(node.uiTransform?.height).toBeGreaterThanOrEqual(80)
    }
  }
}

let run: RunHudProps
beforeEach(() => {
  host.items = []
  host.mobile = false
  run = {
    title: 'Rooftop Run', objective: 'Collect three tokens and reach the finish',
    elapsedMs: 42300, bestMs: 42300, phase: 'running', checkpoint: 1, checkpoints: 2,
    collected: 2, collectibles: 3, health: 75, maxHealth: 100, respawnSeconds: 0,
    notice: 'Checkpoint reached', accentColor: '#FFC459', restart: vi.fn()
  }
})

it.each([
  [false, 'Full'], [true, 'Full'], [false, 'Big timer'], [true, 'Big timer']
] as const)('keeps the %s mobile / %s HUD measurable and restart usable', (mobile, hud) => {
  host.mobile = mobile
  const rendered = draw({ ...run, hud })
  readable(rendered)
  const restart = rendered.find(node => node.uiTransform?.elementId === 'game:restart')
  expect(restart?.onMouseDown).toBeTypeOf('function')
  restart?.onMouseDown?.()
  expect(run.restart).toHaveBeenCalledOnce()
})

it.each([false, true])('keeps the results and replay action measurable on mobile=%s', mobile => {
  host.mobile = mobile
  const rendered = draw({ ...run, phase: 'finished' })
  readable(rendered)
  expect(rendered.some(node => node.value === 'RUN COMPLETE')).toBe(true)
  expect(rendered.some(node => node.value === '2 / 3')).toBe(true)
  const replay = rendered.find(node => node.uiTransform?.elementId === 'game:completion-action-0')
  replay?.onMouseDown?.()
  expect(run.restart).toHaveBeenCalledOnce()
})
