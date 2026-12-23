import { expect, it } from 'vitest'
import { Group } from 'three'
import { runScript } from './run-script'
import { scriptError } from './script-error'

it('points the repair at the calling line without returning the stack or model source', () => {
  const code = 'const value = 0\naddons.draw(value)'
  const draw = () => { throw Error('Use a positive size') }
  let message = ''
  try {
    runScript(code, { draw }, new Group(), [])
  } catch (error) {
    message = scriptError(error, code)
  }
  expect(message).toBe('Model script line 2, column 8. Use a positive size')
})

it('leaves errors outside the generated body unchanged', () => {
  expect(scriptError(new Error('Export failed'), 'draw()')).toBe('Export failed')
  expect(scriptError('Build failed', '')).toBe('Build failed')
})
