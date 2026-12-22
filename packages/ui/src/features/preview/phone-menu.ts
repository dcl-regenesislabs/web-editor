import { entryMode } from '../editor/entry-mode'

// The two ways to see the scene on a phone: the simulator in this tab, and the Decentraland app through a QR.
// Simple mode says where each one happens and what it takes; "As a phone" and "On your phone" read alike.
export const PHONE_MENU = {
  simple: {
    trigger: 'Phone',
    here: 'Try it here',
    hereSub: 'A phone screen in this tab',
    app: 'Open on your phone',
    appSub: 'With a QR code, in the Decentraland app'
  },
  whole: { trigger: 'Preview', here: 'As a phone', hereSub: undefined, app: 'On your phone', appSub: undefined }
} as const

// where the assistant sends the creator for the simulator
export function phoneHerePath(): string {
  const menu = entryMode() ? PHONE_MENU.simple : PHONE_MENU.whole
  return `${menu.trigger} → ${menu.here}`
}
