import { describe, expect, it } from 'vitest'
import { DCL_MODAL_SIZES, dclModalLayout, type DclModalContent } from '../../runtime-modules/pure/dclModalLayout'

const content = (over: Partial<DclModalContent> = {}): DclModalContent =>
  ({ title: 'Leave this scene?', description: 'You will return to Genesis Plaza.', imageAspect: 0, buttons: 2, divider: false, closeButton: true, maxLines: 10, ...over })

describe("dcl-one's Modal measured for React-ECS", () => {
  it('lays out a message as the design does on a desktop', () => {
    const { desktop } = DCL_MODAL_SIZES
    const layout = dclModalLayout(content(), 560, desktop)
    expect(layout.inner).toBe(560 - 2 * 32)
    expect(layout.buttonWidth).toBe((layout.inner - 12) / 2)
    expect(layout.height).toBe(2 * 32 + layout.text + 48 + 56)
    // one action sits in the middle at a fixed width, on a sideways phone too
    expect(dclModalLayout(content({ buttons: 1 }), 560, desktop).buttonWidth).toBe(240)
    expect(dclModalLayout(content({ buttons: 1 }), 720, DCL_MODAL_SIZES.phone).buttonWidth).toBe(360)
  })

  it('grows with its text, up to the line limit', () => {
    const { desktop } = DCL_MODAL_SIZES
    const short = dclModalLayout(content(), 560, desktop)
    const long = dclModalLayout(content({ description: 'Reach the flag first. '.repeat(12) }), 560, desktop)
    const capped = dclModalLayout(content({ description: 'Reach the flag first. '.repeat(40), maxLines: 3 }), 560, desktop)
    expect(long.height).toBeGreaterThan(short.height)
    expect(capped.description).toBe(Math.ceil(3 * desktop.body * 1.5))
    expect(dclModalLayout(content({ description: 'Line one\\nLine two' }), 560, desktop).description).toBe(Math.ceil(2 * desktop.body * 1.5))
  })
})

describe('room for content of its own', () => {
  it('puts it between the text and the actions', () => {
    const { desktop } = DCL_MODAL_SIZES
    const plain = dclModalLayout(content(), 560, desktop)
    const withContent = dclModalLayout(content({ content: 120 }), 560, desktop)
    expect(withContent.height).toBe(plain.height + 120 + desktop.section)
  })
})
