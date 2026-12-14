import { describe, expect, it } from 'vitest'
import { buildViewNote } from './view-note'

describe('buildViewNote', () => {
  it('says nothing in the whole editor', () => {
    expect(buildViewNote({ simple: false, canShowAll: true })).toBe('')
  })

  it('keeps the assistant off the hidden panels in the simple view', () => {
    const note = buildViewNote({ simple: true, canShowAll: true })
    expect(note.startsWith('[Editor view] Simple:')).toBe(true)
    expect(note).toContain('Never send them to a panel, the Inspector')
    expect(note).toContain('Never ask for an import or wait for one')
  })

  it('points to the Advanced button only where the page offers it', () => {
    expect(buildViewNote({ simple: true, canShowAll: true })).toContain('Advanced button at the top right, then Import files')
    const closed = buildViewNote({ simple: true, canShowAll: false })
    expect(closed).not.toContain('Advanced')
    expect(closed).toContain('this page cannot import files')
  })
})
