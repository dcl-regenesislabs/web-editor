import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ErrorDetails } from './ErrorDetails'

it('shows the service error once in the error dialog', () => {
  const message = 'A browser action timed out. The turn stopped; check the scene before retrying.'
  const html = renderToStaticMarkup(createElement(ErrorDetails, { message }))
  expect(html.split(message)).toHaveLength(2)
})
