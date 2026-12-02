import { afterEach, describe, expect, it, vi } from 'vitest'
import { benchSignIn, type BenchFrame } from '../../../web/validate/bench-sign-in.mjs'
import { authenticate } from '../auth.ts'

const PAGE = 'http://localhost:5173'
const SERVICE = 'http://localhost:8787'

interface Host {
  version: number
  services: { projects: string | null }
  identity(): { address: string | null; isGuest: boolean }
  signedFetch(url: string, init?: RequestInit): Promise<Response>
}

// what the driver has of a page: functions cross as source and arguments as JSON, and the page calls back by name
function page(origin: string, host: Host): { frame: BenchFrame; sent: Request[]; names: Record<string, unknown> } {
  const sent: Request[] = []
  const names: Record<string, unknown> = { __dclEditorHost: host }
  vi.stubGlobal('window', names)
  vi.stubGlobal('location', { origin })
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    sent.push(new Request(url, { ...init, headers: { ...init.headers, origin } }))
    return Promise.resolve(new Response('{}'))
  })
  const frame: BenchFrame = {
    evaluate: <Arg, Result>(fn: (arg: Arg) => Result | Promise<Result>, arg?: Arg) => {
      const inPage = new Function(`return (${fn.toString()})`)() as (arg?: Arg) => Result | Promise<Result>
      return Promise.resolve(inPage(arg === undefined ? undefined : JSON.parse(JSON.stringify(arg)) as Arg))
    },
    bind: (name, handler) => {
      names[name] = (payload: string) => { void handler(payload) }
      return Promise.resolve()
    }
  }
  return { frame, sent, names }
}

const guest = (projects: string | null = SERVICE): Host => ({
  version: 1, services: { projects },
  identity: () => ({ address: null, isGuest: true }),
  signedFetch: () => Promise.reject(new Error('not-signed-in'))
})

afterEach(() => vi.unstubAllGlobals())

describe('the benchmark sign-in', () => {
  it('signs a guest on a local stack in as a new wallet the service verifies, for the project service only', async () => {
    const host = guest()
    const { frame, sent } = page(PAGE, host)
    const { address } = await benchSignIn(frame)
    expect(host.identity()).toEqual({ address, isGuest: false })

    await host.signedFetch(`${SERVICE}/projects?limit=5`, { method: 'post', body: '{}' })
    const verified = await authenticate(sent[0], { now: Date.now(), allowedOrigins: [PAGE], maxDelegationMs: 31 * 24 * 60 * 60 * 1000 })
    expect(verified).toEqual({ wallet: address })

    await expect(host.signedFetch('https://peer.example/lambdas/profiles')).rejects.toThrow('not-signed-in')
    expect(sent).toHaveLength(1)
  })

  it('leaves a signed-in page and a stack that is not on this machine alone', async () => {
    const owner = { ...guest(), identity: () => ({ address: '0x1', isGuest: false }) }
    await expect(benchSignIn(page(PAGE, owner).frame)).rejects.toThrow('replaces a guest only')
    expect(owner.identity()).toEqual({ address: '0x1', isGuest: false })

    for (const [origin, projects] of [['https://decentraland.example', SERVICE], [PAGE, 'https://projects.example'], [PAGE, 'http://192.168.1.20:8787']]) {
      const host = guest(projects)
      await expect(benchSignIn(page(origin, host).frame)).rejects.toThrow('on this machine')
      expect(host.identity().isGuest).toBe(true)
    }
  })

  it('makes the page a guest again when the run ends, and after a driver that died', async () => {
    const host = guest()
    const { frame, names } = page(PAGE, host)
    const dead = await benchSignIn(frame, { answerMs: 20 })
    names.__benchSign = () => {}
    await expect(host.signedFetch(`${SERVICE}/projects`)).rejects.toThrow('it is gone')

    const next = await benchSignIn(frame)
    expect(next.address).not.toBe(dead.address)
    expect(host.identity().address).toBe(next.address)
    await next.signOut()
    expect(host.identity()).toEqual({ address: null, isGuest: true })
    await expect(host.signedFetch(`${SERVICE}/projects`)).rejects.toThrow('not-signed-in')
  })
})
