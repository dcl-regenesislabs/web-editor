import { expect, it } from 'vitest'
import { scriptError } from './script-error'

it('points the repair at the calling line without returning the stack or model source', () => {
  const code = 'const value = 0\ndraw(value)'
  const draw = () => { throw Error('Use a positive size') }
  let message = ''
  try {
    new Function('draw', code)(draw)
  } catch (error) {
    message = scriptError(error, code)
  }
  expect(message).toBe('Model script line 2, column 1. Use a positive size')
})

it('leaves errors outside the generated body unchanged', () => {
  expect(scriptError(new Error('Export failed'), 'draw()')).toBe('Export failed')
  expect(scriptError('Build failed', '')).toBe('Build failed')
})
