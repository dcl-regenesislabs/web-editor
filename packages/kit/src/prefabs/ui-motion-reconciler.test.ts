import { describe, expect, it } from 'vitest'
import { createElement, type FunctionComponent, type ReactNode } from 'react'
import createReconciler from 'react-reconciler'
import { WindowMotion, WindowMotionEnd, leavingFor, motionStill } from '../../runtime-modules/uiMotion'

// React's own reconciler, as @dcl/react-ecs drives it: children are rendered after their parent has returned, so this
// checks what a window's body sees, which an eager walk of the element tree cannot.
const noop = () => null
// react-ecs types its elements apart from React's; at run time they are React's own
const Motion = WindowMotion as unknown as FunctionComponent<{ leaving: number | null; still: boolean; children?: ReactNode }>
const MotionEnd = WindowMotionEnd as unknown as FunctionComponent
const host = createReconciler({
  supportsMutation: true,
  isPrimaryRenderer: false,
  noTimeout: -1,
  createInstance: () => ({}),
  createTextInstance: () => ({}),
  appendInitialChild: noop,
  appendChild: noop,
  appendChildToContainer: noop,
  insertBefore: noop,
  insertInContainerBefore: noop,
  removeChild: noop,
  removeChildFromContainer: noop,
  clearContainer: noop,
  commitUpdate: noop,
  commitTextUpdate: noop,
  finalizeInitialChildren: () => false,
  prepareUpdate: () => null,
  shouldSetTextContent: () => false,
  getRootHostContext: () => ({}),
  getChildHostContext: () => ({}),
  getPublicInstance: (instance: unknown) => instance,
  prepareForCommit: noop,
  resetAfterCommit: noop,
  preparePortalMount: noop,
  scheduleTimeout: setTimeout,
  cancelTimeout: clearTimeout,
  getCurrentEventPriority: () => 16,
  getInstanceFromNode: noop,
  beforeActiveInstanceBlur: noop,
  afterActiveInstanceBlur: noop,
  prepareScopeUpdate: noop,
  getInstanceFromScope: noop,
  detachDeletedInstance: noop
})

describe('a window\'s motion, under React\'s reconciler', () => {
  it('reaches the body of the window under each WindowMotion, and nothing after the end', () => {
    const seen: Record<string, { leaving: number | null; still: boolean }> = {}
    const Window = (props: { name: string }) => {
      seen[props.name] = { leaving: leavingFor(), still: motionStill() }
      return createElement('box', null, createElement(Inner, { name: `${props.name}-inner` }))
    }
    const Inner = (props: { name: string }) => {
      seen[props.name] = { leaving: leavingFor(), still: motionStill() }
      return null
    }
    const root = host.createContainer({}, 0, null, false, null, '', noop, null)
    host.updateContainer(createElement('root', null,
      createElement(Motion, { leaving: 0.1, still: false }, createElement(Window, { name: 'closing' })),
      createElement(Motion, { leaving: null, still: true }, createElement(Window, { name: 'measured' })),
      createElement(Motion, { leaving: null, still: false }, createElement(Window, { name: 'open' })),
      createElement(MotionEnd),
      createElement(Window, { name: 'after' })), root, null, null)

    expect(seen.closing).toEqual({ leaving: 0.1, still: false })
    expect(seen['closing-inner']).toEqual({ leaving: 0.1, still: false })
    expect(seen.measured).toEqual({ leaving: null, still: true })
    expect(seen.open).toEqual({ leaving: null, still: false })
    expect(seen.after).toEqual({ leaving: null, still: false })
  })
})
