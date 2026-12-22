import { describe, expect, it } from 'vitest'
import type { DclEditorHostV1 } from '@ui/engine/hosted'
import { withGuestSignIn } from './guest-sign-in'

function hostOf(who: { address: string | null; isGuest: boolean }, refusal: string | null): DclEditorHostV1 {
  return {
    version: 1,
    openProject: 'scene',
    identity: () => who,
    signedFetch: async () => {
      if (refusal !== null) throw new Error(refusal)
      return new Response('{}')
    }
  } as Partial<DclEditorHostV1> as DclEditorHostV1
}

describe('a guest’s sign-in', () => {
  it('is the guest’s own address while the host signs for it', async () => {
    const host = withGuestSignIn(hostOf({ address: '0xA', isGuest: true }, null)) as DclEditorHostV1
    await host.signedFetch('https://projects.test')
    expect(host.identity()).toEqual({ address: '0xA', isGuest: true })
  })

  it('is signed out once the host refuses to sign for it, until another account comes in', async () => {
    const who = { address: '0xA', isGuest: true }
    const host = withGuestSignIn(hostOf(who, 'not-signed-in')) as DclEditorHostV1
    await expect(host.signedFetch('https://projects.test')).rejects.toThrow('not-signed-in')
    expect(host.identity().address).toBeNull()
    who.address = '0xB'
    expect(host.identity().address).toBe('0xB')
  })

  it('survives any other failure', async () => {
    const host = withGuestSignIn(hostOf({ address: '0xA', isGuest: true }, 'Failed to fetch')) as DclEditorHostV1
    await expect(host.signedFetch('https://projects.test')).rejects.toThrow()
    expect(host.identity().address).toBe('0xA')
  })
})
