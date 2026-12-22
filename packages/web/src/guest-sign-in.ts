import type { DclEditorHost } from '@ui/engine/hosted'

// Some guests have an address the host holds no sign-in for: `?guest=1`, or any guest on a host
// older than dcl-one#5291. Only a signature tells, so the first refusal makes that guest signed out
// for the whole editor. Inherits from the host, which goes on changing its own fields.
export function withGuestSignIn(host: DclEditorHost): DclEditorHost {
  if (host.version === 0) return host
  let refused: string | null = null
  const identity: DclEditorHost['identity'] = () => {
    const who = host.identity()
    return who.isGuest && who.address === refused ? { address: null, isGuest: true } : who
  }
  const signing = async <T>(request: () => Promise<T>): Promise<T> => {
    const { address, isGuest } = host.identity()
    try {
      return await request()
    } catch (error) {
      if (isGuest && error instanceof Error && error.message === 'not-signed-in') refused = address
      throw error
    }
  }
  const signs: Pick<typeof host, 'identity' | 'signedFetch' | 'signDeployment'> = {
    identity,
    signedFetch: (url, init) => signing(() => host.signedFetch(url, init)),
    signDeployment: (request) => signing(() => host.signDeployment(request))
  }
  return Object.assign(Object.create(host) as typeof host, signs)
}
