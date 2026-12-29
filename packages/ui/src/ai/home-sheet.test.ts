import { describe, expect, it } from 'vitest'
import { around, castOf, castProblems, plainMiddle, wordProblems } from './home-sheet'

const hero = { x: 40, y: 20, w: 600, h: 980 }, friend = { x: 860, y: 40, w: 520, h: 560 }, button = { x: 760, y: 740, w: 740, h: 200 }

describe('the home screen\'s characters and button', () => {
  it('tells them apart by place and shape, in any order', () => {
    expect(castOf([hero, friend, button])).toEqual({ hero, friend, button })
    expect(castOf([button, friend, hero, { x: 0, y: 0, w: 9, h: 9 }])).toEqual({ hero, friend, button })
    expect(castOf([hero, button])).toBeNull()
    expect(castProblems({ hero, friend, button })).toEqual([])
  })

  it('refuses a small hero, a tall button and a character cut by the edge', () => {
    expect(castProblems({ hero: { ...hero, h: 400 }, friend, button }).join(' ')).toContain('nearly as tall')
    expect(castProblems({ hero, friend, button: { ...button, h: 400, y: 600 } }).join(' ')).toContain('four times as wide')
    expect(castProblems({ hero: { ...hero, x: 0 }, friend, button }).join(' ')).toContain('character on the left is cut off')
  })

  it('finds the middle of a button\'s plain face, over a seal at its foot', () => {
    const width = 100, height = 40, data = new Uint8ClampedArray(width * height * 4)
    const paint = (x0: number, y0: number, x1: number, y1: number, color: number[]) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) data.set([...color, 255], (y * width + x) * 4) }
    paint(0, 2, width, 28, [200, 160, 60])
    paint(8, 5, 92, 25, [70, 45, 30])
    paint(40, 25, 60, 40, [200, 20, 20])
    expect(plainMiddle({ data, width, height })).toBe(15)
  })

  it('refuses a button the word does not read on from end to end', () => {
    const width = 100, height = 30
    const face = (colorAt: (x: number) => number[]) => ({ width, height, data: new Uint8ClampedArray(Array.from({ length: width * height }, (_, i) => colorAt(i % width)).flat()) })
    const dark = [70, 20, 30, 255], pale = [250, 240, 200, 255], none = [0, 0, 0, 0]
    expect(wordProblems(face(() => dark), '#FFFFFF')).toEqual([])
    expect(wordProblems(face((x) => x > 38 && x < 62 ? dark : pale), '#FFFFFF').join(' ')).toContain('do not read across')
    expect(wordProblems(face((x) => x > 33 && x < 67 ? dark : none), '#FFFFFF').join(' ')).toContain('wider')
  })

  it('takes a logo of several parts as one', () => {
    expect(around([{ x: 10, y: 20, w: 30, h: 40 }, { x: 100, y: 5, w: 50, h: 10 }])).toEqual({ x: 10, y: 5, w: 140, h: 55 })
  })
})
