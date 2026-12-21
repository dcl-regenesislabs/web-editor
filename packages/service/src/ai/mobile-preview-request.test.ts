import { expect, it } from 'vitest'
import { mobilePreviewRequested } from './mobile-preview-request.ts'

it.each([
  'Abrí el Mobile Preview', 'Mostrame la vista previa del móvil', 'Probalo en el celular',
  'Open the phone preview', 'Test the touch controls', 'Can you test it on a phone?',
  'Hacé un juego. Después revisá en mobile.', 'Abrí mobile', 'Mostrame cómo se ve en el celu',
  'Show me how it looks on mobile'
])('allows an explicit mobile runtime request: %s', message => {
  expect(mobilePreviewRequested(message)).toBe(true)
})

it.each([
  'Mobile Preview', 'Make a game I can play on mobile', 'I want it to run on my phone', 'Why open the mobile preview?', 'Make a mobile friendly game.',
  'El botón falla en el celular', 'Que se pueda jugar en móvil y desktop', 'No abras el Mobile Preview',
  'Never test on mobile', 'Build a mobile game and test on desktop', 'Check mobile compatibility',
  'Test the game and add mobile controls', 'Probar el juego sin abrir la vista móvil',
  'Necesito un juego para celular. Probalo.'
])('keeps preview off by default: %s', message => {
  expect(mobilePreviewRequested(message)).toBe(false)
})
