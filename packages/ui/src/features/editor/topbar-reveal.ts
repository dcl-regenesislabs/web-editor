import { useEffect, type RefObject } from 'react'

// Hiding again only a few pixels below the band keeps a pointer resting on its edge from flickering.
const HIDE_SLACK = 8

// The hidden bar lets clicks through to the canvas, so it can't use :hover to reveal across its
// whole band; track the pointer instead. The `near` class is set
// on the element inside the move that earns it, not through a render: a press right after that
// move is hit-tested before React's next render, and while the bar is still click-through the
// press lands on the canvas instead.
export function useRevealNearPointer(barRef: RefObject<HTMLElement>): void {
  useEffect(() => {
    const onMove = (e: PointerEvent): void => {
      const bar = barRef.current
      if (bar === null) return
      const shown = bar.classList.contains('near')
      const next = shown ? e.clientY <= bar.offsetHeight + HIDE_SLACK : e.clientY <= bar.offsetHeight
      if (next !== shown) bar.classList.toggle('near', next)
    }
    window.addEventListener('pointermove', onMove)
    return () => window.removeEventListener('pointermove', onMove)
  }, [barRef])
}
