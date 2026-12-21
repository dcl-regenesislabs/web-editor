import { expect, it } from 'vitest'
import { phoneLead } from './phone-overlap.ts'
import { observations } from './measurements.ts'

const start = { type: 'toolCall', name: 'playtest', id: 'start', arguments: { action: 'start' } }
const editor = { type: 'toolCall', name: 'view', id: 'editor', arguments: { target: 'editor' } }
const phone = { type: 'toolCall', name: 'view', id: 'phone', arguments: { target: 'mobile', openIfClosed: true } }

it('uses only consecutive, explicit desktop checks as a head start for the first phone request', () => {
  expect(phoneLead([start, editor, phone])).toBe('start')
  expect(phoneLead([start, phone])).toBe('start')
  expect(phoneLead([editor, phone])).toBe('editor')
  expect(phoneLead([start, { name: 'build' }, editor, phone])).toBe('editor')
  expect(phoneLead([start, { name: 'build' }, phone])).toBeUndefined()
  expect(phoneLead([start, { ...editor, arguments: {} }, phone])).toBeUndefined()
  expect(phoneLead([start, { ...editor, arguments: { target: 'editor', entity: 'Box' } }, phone])).toBeUndefined()
  expect(phoneLead([{ ...start, arguments: { action: 'start', platform: 'mobile' } }, phone])).toBeUndefined()
  expect(phoneLead([editor, { ...phone, arguments: { target: 'mobile' } }])).toBeUndefined()
  expect(phoneLead([editor, { ...phone, arguments: { ...phone.arguments, from: {} } }])).toBeUndefined()
  expect(phoneLead([phone, editor, phone])).toBeUndefined()
})

it('measures overlap eligibility only within a single reply regardless of later success', () => {
  const m = observations()
  for (const content of [[editor], [phone], [start, editor, phone]]) m.observe({ role: 'assistant', content })
  expect(m.finish()).toMatchObject({ 'view.mobileOverlapEligible': 1, 'view.mobile': 2 })
})

it('times the group through tool result delivery and keeps failed attempts in the denominator', () => {
  const m = observations()
  const ask = { role: 'assistant', content: [editor, phone] }
  const reply = { role: 'toolResult', toolCallId: 'phone', content: [{ type: 'image' }] }
  m.observe(ask, 1000)
  m.observe(reply, 3500)
  m.observe(ask, 5000)
  m.observe({ ...reply, content: [], isError: true }, 9000)
  expect(m.finish()).toMatchObject({
    'view.mobileOverlapEligible': 2, 'view.mobileGroupPictures': 1, 'view.mobileGroupMs': 6500
  })
})
