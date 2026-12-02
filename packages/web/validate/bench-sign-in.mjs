// A sign-in for unattended benchmark runs (docs/ASSISTANT-BENCHMARK.md): a guest's page is handed a wallet made for this
// run, so the assistant can be driven without a person's account. None of it ships. It runs in the driver, against
// the page the driver was pointed at, only when EDITOR_BENCH_SIGN_IN=1 and only when that page and its project
// service are on this machine. The service is not asked to trust anything: it verifies these signatures like any other.
import { createTestWallet } from '../../service/src/testing/wallet.ts'

export const BENCH_SIGN_IN = 'EDITOR_BENCH_SIGN_IN'
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]']
const DAY_MINUTES = 24 * 60

function localUrl(value) {
  try {
    const url = new URL(value)
    return LOOPBACK.includes(url.hostname) ? url : null
  } catch { return null }
}

/** The key stays in this process and dies with it; the page gets the headers of one request at a time. */
export async function createBenchSigner({ origin, projects }) {
  const base = localUrl(projects)
  if (localUrl(origin) === null || base === null) throw new Error('The benchmark sign-in needs the page and the project service on this machine (localhost).')
  const wallet = await createTestWallet({ origin, validMinutes: DAY_MINUTES })
  const root = base.pathname.replace(/\/$/, '')
  return {
    address: wallet.address,
    headers(method, url) {
      const target = new URL(url)
      if (target.origin !== base.origin || !(target.pathname === root || target.pathname.startsWith(`${root}/`))) {
        throw new Error('The benchmark sign-in signs for the local project service only.')
      }
      // the browser sets Origin itself
      const { origin: _origin, ...headers } = wallet.headers(method.toUpperCase(), url)
      return headers
    }
  }
}

/** Runs in the page, so it uses nothing from this file. Only a guest is replaced, and only towards the project
 *  service: every other signature is still the host's to give, and it gives a guest none. */
export function installBenchHost({ address, projects, answerMs }) {
  const host = window.__dclEditorHost
  if (host?.version !== 1) throw new Error('This page has no editor host that signs.')
  // a driver that died without signing out left its wallet on the page, with nobody to sign for it
  window.__benchSignOut?.()
  if (!host.identity().isGuest) throw new Error('This page is signed in. The benchmark sign-in replaces a guest only.')
  const guest = { identity: host.identity, signedFetch: host.signedFetch }
  const signedByHost = host.signedFetch.bind(host)
  const waiting = new Map()
  let asked = 0
  const settle = (id, headers, error) => {
    const request = waiting.get(id)
    if (request === undefined) return
    waiting.delete(id)
    clearTimeout(request.timer)
    if (error) request.reject(new Error(error))
    else request.resolve(headers)
  }
  window.__benchSigned = settle
  window.__benchSignOut = () => {
    host.identity = guest.identity
    host.signedFetch = guest.signedFetch
    for (const id of [...waiting.keys()]) settle(id, null, 'The benchmark sign-in ended.')
    delete window.__benchSigned
    delete window.__benchSignOut
  }
  host.identity = () => ({ address, isGuest: false })
  host.signedFetch = async (url, init = {}) => {
    if (url !== projects && !url.startsWith(`${projects}/`)) return signedByHost(url, init)
    const method = (init.method ?? 'GET').toUpperCase()
    const headers = await new Promise((resolve, reject) => {
      const id = ++asked
      const timer = setTimeout(() => settle(id, null, 'The benchmark driver did not sign: it is gone.'), answerMs)
      waiting.set(id, { resolve, reject, timer })
      window.__benchSign(JSON.stringify({ id, method, url }))
    })
    return fetch(url, { method, body: init.body, signal: init.signal, headers: { ...init.headers, ...headers } })
  }
}

/** Signs the guest of an attached page in as a new wallet. The wallet lasts until signOut or the end of this process,
 *  so every turn of one conversation has to be driven by the same process. */
export async function benchSignIn(frame, { answerMs = 10000 } = {}) {
  const page = await frame.evaluate(() => ({ origin: location.origin, projects: window.__dclEditorHost?.services?.projects ?? null }))
  if (typeof page.projects !== 'string') throw new Error('This page has no project service to sign in to.')
  const signer = await createBenchSigner(page)
  await frame.bind('__benchSign', async (payload) => {
    const { id, method, url } = JSON.parse(payload)
    let headers = null
    let error = null
    try { headers = signer.headers(method, url) } catch (failure) { error = failure instanceof Error ? failure.message : String(failure) }
    await frame.evaluate(({ id, headers, error }) => window.__benchSigned?.(id, headers, error), { id, headers, error })
  })
  await frame.evaluate(installBenchHost, { address: signer.address, projects: page.projects.replace(/\/$/, ''), answerMs })
  return { address: signer.address, signOut: () => frame.evaluate(() => window.__benchSignOut?.()) }
}
