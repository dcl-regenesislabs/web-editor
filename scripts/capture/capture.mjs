#!/usr/bin/env node
// Runs a capture scenario in the web editor and saves its screenshots, in one command:
//
//   node scripts/capture/capture.mjs <scenario.json> --out <dir> [--bevy /tmp/ext/dcl-one]
//
// It reuses the stack on --page and the Chrome on --cdp when they answer, and otherwise starts them
// the way SKILL.md does (npm run dev; Chrome headed with WebGPU) and stops them at the end. Each
// run signs in a fresh guest in a fresh browser context, makes a new (Blank) scene and drives it
// through the editor's assistant tools (packages/web/src/shell/automation.ts). Each screenshot's
// path is printed on its own line on stdout; progress goes to stderr. SKILL.md documents the steps.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { connect } from './cdp.mjs'
import { localRealm } from './local-realm.mjs'
import { parseScenario, toWorld } from './scenario.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string' },
    page: { type: 'string', default: 'http://localhost:5173' },
    cdp: { type: 'string', default: '9222' },
    bevy: { type: 'string', default: process.env.BEVY_DIR },
    chrome: { type: 'string', default: process.env.CHROME },
    'allow-software': { type: 'boolean', default: false },
    'local-realm': { type: 'boolean', default: false },
    keep: { type: 'boolean', default: false }
  }
})
if (positionals.length !== 1 || opts.out === undefined) {
  console.error('usage: node scripts/capture/capture.mjs <scenario.json> --out <dir> [--bevy <dcl-one>] [--page <url>] [--cdp <port>] [--local-realm] [--keep]')
  process.exit(2)
}
const scenario = parseScenario(JSON.parse(fs.readFileSync(positionals[0], 'utf8')))
const page = opts.page.replace(/\/+$/, '')
const editorUrl = `${page}/?editor&editor-features=experimental,advanced&editorAutomation`
const landing = opts['local-realm'] ? localRealm(editorUrl) : null
const out = path.resolve(opts.out)
fs.mkdirSync(out, { recursive: true })
const say = (line) => process.stderr.write(`[capture] ${line}\n`)
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// An error no amount of waiting fixes: until() gives it up at once instead of at its deadline.
class Fatal extends Error {}

// Polls probe until it answers something truthy. A probe that hangs is given up after PROBE_MS and
// tried again, within the same deadline.
const PROBE_MS = 20_000
async function until(what, ms, probe) {
  const deadline = Date.now() + ms
  let last = null
  for (;;) {
    let timer
    const left = Math.max(0, Math.min(PROBE_MS, deadline - Date.now()))
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`a check got no answer in ${left / 1000} s`)), left) })
    try {
      const value = await Promise.race([probe(), late])
      if (value) return value
    } catch (e) {
      if (e instanceof Fatal) throw e
      last = e
    } finally {
      clearTimeout(timer)
    }
    if (Date.now() >= deadline) throw new Error(`timed out after ${ms / 1000} s waiting for ${what}${last ? ` (${last.message})` : ''}`)
    await sleep(500)
  }
}

// Stopping something that already stopped is fine; anything else is worth a line.
function kill(pid, what) {
  try {
    process.kill(-pid, 'SIGTERM')
  } catch (e) {
    if (e.code !== 'ESRCH') say(`could not stop ${what}: ${e.message}`)
  }
}

const answers = (url) => fetch(url).then((r) => r.ok, () => false)
const listening = (port) => new Promise((resolve) => {
  const socket = net.createConnection({ port, host: '127.0.0.1' })
  socket.once('connect', () => { socket.destroy(); resolve(true) })
  socket.once('error', () => resolve(false))
})

// ---- the stack and the browser, started only when nothing answers ----

const cleanup = []
let stopped = false

// Runs once: at the end, on Ctrl-C or SIGTERM, or after an error nothing caught. What was started in
// its own process group gets no terminal signal, so it is stopped here or not at all.
async function stopAll() {
  if (stopped) return
  stopped = true
  if (opts.keep) {
    say('--keep: leaving the windows, Chrome and the stack running')
    return
  }
  for (const stop of cleanup) {
    try {
      await stop()
    } catch (e) {
      say(`cleanup step failed: ${e.message}`)
    }
  }
}
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143]]) {
  process.once(signal, () => {
    say(`${signal}: stopping what this run started`)
    void stopAll().finally(() => process.exit(code))
  })
}
for (const event of ['uncaughtException', 'unhandledRejection']) {
  process.once(event, (e) => {
    say(`FAILED: ${e instanceof Error ? e.message : String(e)}`)
    void stopAll().finally(() => process.exit(1))
  })
}

// A process in its own group, stopped by stopAll. Its failing to start or exiting early is fatal to the
// wait for it, not a reason to keep polling.
function startDetached(command, args, options, what) {
  const child = spawn(command, args, { ...options, detached: true })
  let failure = null
  child.on('error', (e) => { failure = new Fatal(`could not start ${what}: ${e.message}`) })
  child.on('exit', (code, signal) => { failure ??= new Fatal(`${what} exited (${signal ?? code})`) })
  cleanup.push(() => { if (child.pid !== undefined) kill(child.pid, what) })
  return {
    alive: () => {
      if (failure !== null) throw failure
      return true
    }
  }
}

async function ensureStack() {
  if (await answers(page)) return
  if (opts.bevy === undefined) throw new Error(`nothing answers on ${page}: start the stack (SKILL.md section 2) or pass --bevy <dcl-one checkout>`)
  // dev moves every port by 100 per slot: --page names the slot
  const slot = (Number(new URL(page).port) - 5173) / 100
  if (!Number.isInteger(slot) || slot < 0 || slot > 9) throw new Error(`--page ${page} is no dev page: its port is 5173 + 100 × slot (0–9)`)
  const log = path.join(out, 'stack.log')
  say(`starting the stack (npm run dev, slot ${slot}), log in ${log}`)
  const logFile = fs.openSync(log, 'w')
  const stack = startDetached('npm', ['run', 'dev', '--', '--bevy', opts.bevy, '--slot', String(slot)], { cwd: root, stdio: ['ignore', logFile, logFile] }, `npm run dev (log in ${log})`)
  fs.closeSync(logFile)
  const bridge = 8100 + slot * 100
  await until('the stack (vite and the bridge scene)', 600_000, async () =>
    stack.alive() && (await answers(page)) && (await listening(bridge)))
}

function chromeBinary() {
  if (opts.chrome !== undefined) return opts.chrome
  const mac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  if (process.platform === 'darwin' && fs.existsSync(mac)) return mac
  for (const name of ['google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser']) {
    if (spawnSync('which', [name]).status === 0) return name
  }
  throw new Error('no Chrome found: pass --chrome <binary> or start one with --remote-debugging-port')
}

async function ensureChrome() {
  if (await answers(`http://127.0.0.1:${opts.cdp}/json/version`)) return
  if (spawnSync('which', ['fleet-chrome']).status === 0 && opts.cdp === '9222') {
    say('starting Chrome (fleet-chrome)')
    if (spawnSync('fleet-chrome', ['start'], { stdio: ['ignore', 'ignore', 'inherit'] }).status !== 0) throw new Error('fleet-chrome start failed')
    cleanup.push(() => spawnSync('fleet-chrome', ['stop']))
    return
  }
  // headed on purpose: headless Chrome renders WebGPU in software. The flags are fleet-chrome's, which
  // include running the GPU process outside its sandbox on Linux.
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-chrome-'))
  const flags = ['--window-size=1600,900', '--enable-unsafe-webgpu', '--ignore-gpu-blocklist', `--remote-debugging-port=${opts.cdp}`,
    `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check',
    ...(process.platform === 'linux' ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--disable-gpu-sandbox'] : [])]
  say('starting Chrome')
  const chrome = startDetached(chromeBinary(), [...flags, 'about:blank'], { stdio: 'ignore' }, 'Chrome')
  await until('Chrome\'s DevTools port', 60_000, async () => chrome.alive() && answers(`http://127.0.0.1:${opts.cdp}/json/version`))
}

// ---- windows: each one a fresh browser context, so a fresh guest ----

let cdp
const windows = {}

async function openWindow(name, url) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext', { disposeOnDetach: !opts.keep })
  const { targetId } = await cdp.send('Target.createTarget', { url, browserContextId, newWindow: true, width: 1600, height: 900 })
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true })
  windows[name] = { context: browserContextId, page: sessionId, frame: null, frameTarget: null }
  if (!opts.keep) cleanup.unshift(() => cdp.send('Target.disposeBrowserContext', { browserContextId })
    .catch((e) => say(`could not close the ${name} window: ${e.message}`)))
  return windows[name]
}

// The explorer's app.html, where the HUD, the engine and the editor live; it is replaced on reloads.
async function frame(win) {
  const { targetInfos } = await cdp.send('Target.getTargets')
  const target = targetInfos.find((t) => t.type === 'iframe' && t.browserContextId === win.context && new URL(t.url).pathname.endsWith('/app.html'))
  if (target === undefined) throw new Error('the explorer has not loaded yet')
  // a frame reloaded in place keeps its target id but loses the session: see the detach listener
  if (win.frameTarget !== target.targetId || win.frame === null) {
    win.frame = (await cdp.send('Target.attachToTarget', { targetId: target.targetId, flatten: true })).sessionId
    win.frameTarget = target.targetId
  }
  return win.frame
}

// The functions below run in the page. Each gets allElements: every element, through shadow roots.
function allElements() {
  const all = []
  const walk = (node) => {
    for (const el of node.querySelectorAll('*')) {
      all.push(el)
      if (el.shadowRoot) walk(el.shadowRoot)
    }
  }
  walk(document)
  return all
}
const withDom = (fn) => `(...args) => { ${allElements}; return (${fn})(...args) }`

// Clicks the first visible, enabled control whose label starts with `text`.
function clickControl(text, selector) {
  const all = allElements()
  const label = (el) => (el.getAttribute('aria-label') || el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase()
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  const el = all.find((e) => e.matches(selector) && !e.disabled && shown(e) && label(e).startsWith(text.toLowerCase()))
  if (el === undefined) return false
  el.click()
  return true
}

function hasControl(text, selector) {
  const all = allElements()
  return all.some((e) => e.matches(selector) && (e.getAttribute('aria-label') ?? '').toLowerCase().startsWith(text.toLowerCase()))
}

function signInForm(name) {
  const all = allElements()
  const field = all.find((e) => e.matches('input[type=text],input:not([type])') && /name/i.test(`${e.getAttribute("aria-label")} ${e.placeholder} ${e.name} ${e.id}`))
  const terms = all.find((e) => e.matches('input[type=checkbox],[role=checkbox]'))
  if (field === undefined || terms === undefined) return false
  // React keeps its own copy of the value: set it the way typing does
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, name)
  field.dispatchEvent(new Event('input', { bubbles: true }))
  const ticked = () => terms.checked === true || terms.getAttribute('aria-checked') === 'true'
  if (!ticked()) (terms.closest('label') ?? terms).click()
  return ticked()
}

// The explorer names every url parameter it does not read, editorAutomation included, in a dialog
// over the page; the editor still reads it.
function dismissParamNotice() {
  const all = allElements()
  const notice = all.find((e) => e.children.length === 0 && e.textContent.trim() === 'Unrecognised link parameters')
  const dialog = notice?.closest('[role=alertdialog],[role=dialog],dialog') ?? undefined
  const ok = dialog === undefined ? undefined : [...dialog.querySelectorAll('button')].find((b) => b.textContent.trim().toLowerCase() === 'ok')
  ok?.click()
  return ok !== undefined
}

// The explorer's loading screen ("Loading 92%", "Travelling to …"), drawn over the Create page.
function loadingShown() {
  const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
  return allElements().some((e) => e.children.length === 0 && shown(e) && /^(loading\s+\d+\s*%|travelling to\b)/i.test(e.textContent.trim()))
}

const WALK_SECONDS = 20
const CONTROLS = 'button,[role=button],[role=tab],[role=radio]'
async function click(win, text) {
  const f = await frame(win)
  await cdp.evaluate(f, withDom(dismissParamNotice))
  return cdp.evaluate(f, withDom(clickControl), text, CONTROLS)
}

async function consoleCommand(win, command, ...args) {
  return cdp.evaluate(await frame(win), (line) => window.engine_console_command(line), [command, ...args].join(' '))
}

function position(text) {
  const match = /\(\s*([-\d.e+]+),\s*([-\d.e+]+),\s*([-\d.e+]+)\s*\)/i.exec(String(text))
  if (match === null) return null
  const [x, y, z] = match.slice(1).map(Number)
  return [x, y, z].every(Number.isFinite) ? { x, y, z } : null
}

// One assistant tool on the host's editor; a failed one throws with the editor's own message.
async function tool(name, args) {
  const text = await cdp.evaluate(await frame(windows.host), (n, a) => window.__dclEditorAutomation.tool(n, a), name, args)
  const answer = JSON.parse(text)
  if (answer?.ok === false) throw new Error(`${name}: ${answer.error ?? JSON.stringify(answer).slice(0, 300)}`)
  if (Array.isArray(answer?.problems) && answer.problems.length > 0) throw new Error(`${name}: ${answer.problems.join('; ')}`)
  return answer
}

// ---- the host: sign in, make a scene, open the editor ----

async function adapter(win) {
  const info = await until('a WebGPU adapter', 60_000, async () =>
    cdp.evaluate(await frame(win), async () => {
      const found = await navigator.gpu?.requestAdapter()
      return found ? { vendor: found.info.vendor, architecture: found.info.architecture, description: found.info.description } : null
    }))
  const software = /swiftshader|llvmpipe/i.test(`${info.architecture} ${info.description}`)
  say(`WebGPU adapter: ${info.vendor} ${info.architecture}${software ? ' (software)' : ''}`)
  if (software && !opts['allow-software']) throw new Error('the page got a software adapter, so its screenshots prove nothing about rendering; run on a hardware GPU (or --allow-software)')
}

async function signIn(win) {
  await until('the welcome screen', 120_000, () => click(win, 'Play as guest'))
  await until('the starting look', 30_000, () => click(win, 'Continue'))
  await until('the name and terms form', 30_000, async () => cdp.evaluate(await frame(win), withDom(signInForm), scenario.scene.player))
  await until('Jump in', 30_000, () => click(win, 'Jump in'))
  say(`signed in as ${scenario.scene.player}`)
}

async function openEditor() {
  const win = await openWindow('host', landing ? `${page}/` : editorUrl)
  if (landing) await enterPreview(win, landing.entries, landing.url)
  await adapter(win)
  if (landing) await until('the local guest to spawn', 180_000, async () => position(await consoleCommand(win, '/player_position')) !== null)
  else await signIn(win)
  // Create takes clicks underneath the loading screen while travel can still undo a scene change.
  const loading = async () => cdp.evaluate(await frame(win), withDom(loadingShown))
  if (!landing) await until('the loading screen', 15_000, loading).catch(() => say('no loading screen seen after Jump in'))
  await until('the first realm to load', 180_000, async () => !(await loading()))
  // every new scene starts from Blank: the button opens it in the editor, with no starter to pick
  await until('the Create page', 120_000, () => click(win, '+ New scene'))
  await until('the editor', 180_000, async () => {
    const f = await frame(win)
    const ready = await cdp.evaluate(f, () => window.__dclEditorAutomation !== undefined)
    if (!ready) throw new Error('the page has no editor automation: was it built from this checkout (npm run build -w @dcl-editor/web)?')
    return (await cdp.evaluate(f, withDom(hasControl), 'Run the scene', CONTROLS)) && cdp.evaluate(f, () => window.__dclEditorAutomation.ready())
  })
  await until('the link parameter notice to close', 30_000, async () => !(await cdp.evaluate(await frame(win), withDom(dismissParamNotice))))
  const sceneJson = JSON.parse((await tool('read_file', { path: 'scene.json' })).content)
  win.base = sceneJson.scene?.base ?? sceneJson.scene?.parcels?.[0] ?? '0,0'
  say(`editor ready; the scene's base parcel is ${win.base}`)
}

// ---- the guest: a second player in its own context, on the host's preview realm ----

async function enterPreview(win, entries, url) {
  await until('the preview service worker', 60_000, () => cdp.evaluate(win.page, () => navigator.serviceWorker.ready.then(() => true)))
  await cdp.evaluate(win.page, async (list) => {
    const cache = await caches.open('dcl-editor-preview-v1')
    for (const e of list) await cache.put(e.url, new Response(Uint8Array.from(atob(e.body), (c) => c.charCodeAt(0)), { headers: e.headers }))
  }, entries)
  await cdp.send('Page.navigate', { url }, win.page)
  win.frameTarget = null
}

async function openGuest(at) {
  const host = windows.host
  // the preview realm lives in the host context's cache, which another context cannot read
  const entries = await cdp.evaluate(host.page, async (skip) => {
    const cache = await caches.open('dcl-editor-preview-v1')
    const out = []
    for (const request of await cache.keys()) {
      if (skip && request.url.startsWith(skip)) continue
      const response = await cache.match(request)
      const bytes = new Uint8Array(await response.arrayBuffer())
      let binary = ''
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      out.push({ url: request.url, headers: [...response.headers], body: btoa(binary) })
    }
    return out
  }, landing?.realm ?? null)
  const realms = [...new Set(entries.map((e) => /^(.*\/preview\/[^/]+\/)/.exec(e.url)?.[1]).filter(Boolean))]
  if (realms.length !== 1) throw new Error(`expected one preview realm in the host, found ${realms.length}`)
  const win = await openWindow('guest', `${page}/`)
  await enterPreview(win, entries, `${page}/?realm=${encodeURIComponent(realms[0])}&guest=1`)
  await until('the guest in the scene', 180_000, async () => position(await consoleCommand(win, '/player_position')) !== null)
  const players = await until('the host and the guest to see each other', 60_000, async () => {
    const list = String(await consoleCommand(win, '/connected_players')).split(',').filter((s) => s.trim() !== '')
    return list.length >= 2 ? list.length : null
  })
  say(`guest joined; ${players} players connected`)
  if (at !== undefined) await moveTo(win, at)
}

// walks there with the player controller, as the playtest tool does; the published engine has no teleport to a point
async function moveTo(win, local) {
  const to = toWorld(local, windows.host.base)
  await consoleCommand(win, '/walk_player_to', to.x, to.y, to.z, WALK_SECONDS)
}

// ---- the steps ----

const AIM_TOLERANCE = 5
const SETTLE_MS = 3000

// Degrees between where the camera looks and the point; null unread. The scene's CameraEntity transform
// is relative to the scene's base parcel, like the scenario's points.
function aimError(transform, at) {
  if (transform?.rotation === undefined || transform.position === undefined) return null
  const { x, y, z, w } = transform.rotation
  const forward = [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]
  const to = [at.x - transform.position.x, at.y - transform.position.y, at.z - transform.position.z]
  const cos = (forward[0] * to[0] + forward[1] * to[1] + forward[2] * to[2]) / (Math.hypot(...forward) * Math.hypot(...to))
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI
}

let playing = false

// settle: wait for the build first. A failure screenshot does not: the build may be what failed.
async function shot(win, name, { settle = true } = {}) {
  if (settle && win === windows.host && !playing) {
    // a placed prefab draws once the preview has built it: wait for that build, then for the engine to load it
    const f = await frame(win)
    if (!(await cdp.evaluate(f, () => window.__dclEditorAutomation.flush()))) throw new Error('the scene did not build; see the editor\'s logs')
    await sleep(SETTLE_MS)
  }
  await cdp.evaluate(await frame(win), withDom(dismissParamNotice))
  await cdp.send('Page.bringToFront', {}, win.page)
  await sleep(300)
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }, win.page)
  const file = path.join(out, `${name}.png`)
  fs.writeFileSync(file, Buffer.from(data, 'base64'))
  process.stdout.write(`${file}\n`)
}

// The guest has no playtest tool: the same synthetic press on its canvas, in device pixels.
function pressCanvas(x, y) {
  const canvas = document.querySelector('canvas')
  if (canvas === null) throw new Error('no canvas')
  const rect = canvas.getBoundingClientRect()
  const point = { clientX: (rect.left + x * rect.width) * devicePixelRatio, clientY: (rect.top + y * rect.height) * devicePixelRatio, bubbles: true, pointerId: 1, pointerType: 'mouse', isPrimary: true }
  canvas.dispatchEvent(new PointerEvent('pointermove', point))
  canvas.dispatchEvent(new PointerEvent('pointerdown', { ...point, button: 0, buttons: 1 }))
  return new Promise((resolve) => setTimeout(() => {
    canvas.dispatchEvent(new PointerEvent('pointerup', { ...point, button: 0, buttons: 0 }))
    resolve(true)
  }, 100))
}

async function run(step) {
  const host = windows.host
  switch (step.action) {
    case 'place': {
      const request = { type: 'placePrefab', slug: step.prefab, ...(step.name ? { name: step.name } : {}), ...(step.params ? { params: step.params } : {}) }
      if (step.position) request.position = toWorld(step.position, host.base)
      return tool('scene_request', { request })
    }
    case 'set': return tool('scene_request', { request: { type: 'setParams', to: step.entity, params: step.params } })
    case 'tool': return tool(step.tool, step.args)
    case 'play':
      await tool('playtest', { action: 'start' })
      playing = true
      return
    case 'stop':
      await tool('playtest', { action: 'stop' })
      playing = false
      return
    case 'guest': return openGuest(step.at)
    case 'move': return moveTo(windows[step.window], step.to)
    case 'aim': {
      const from = step.from ? toWorld(step.from, host.base) : position(await consoleCommand(host, '/player_position'))
      if (from === null) throw new Error('the host\'s position could not be read: give aim a "from"')
      const at = toWorld(step.at, host.base)
      await cdp.send('Page.bringToFront', {}, host.page)
      await cdp.evaluate(await frame(host), (f, a) => window.__dclEditorAutomation.aim(f, a), from, at)
      const off = await until(`the camera to face ${step.at.x} ${step.at.y} ${step.at.z}`, 10_000, async () => {
        const degrees = aimError(JSON.parse(await consoleCommand(host, '/crdt_snapshot'))['2']?.Transform, step.at)
        return degrees !== null && degrees <= AIM_TOLERANCE ? degrees : null
      })
      return say(`the camera faces the aim point, ${off.toFixed(1)}° off`)
    }
    case 'click':
      await cdp.send('Page.bringToFront', {}, windows[step.window].page)
      if (step.window === 'host') return tool('playtest', { action: 'click', x: step.x, y: step.y })
      return cdp.evaluate(await frame(windows.guest), pressCanvas, step.x, step.y)
    case 'key': return tool('playtest', { action: 'input', keys: [step.key], durationMs: step.ms })
    case 'wait': return sleep(step.ms)
    case 'waitFor': return tool('playtest', { action: 'steps', steps: [{ action: 'waitFor', hud: step.hud, timeoutMs: step.ms }] })
    case 'shot': return shot(windows[step.window], step.name)
  }
  throw new Error(`unknown step ${step.action}`)
}

let failed = false
try {
  await ensureStack()
  await ensureChrome()
  cdp = await connect(opts.cdp)
  cdp.onDetach((sessionId) => {
    for (const win of Object.values(windows)) if (win.frame === sessionId) win.frame = null
  })
  await openEditor()
  for (const [i, step] of scenario.steps.entries()) {
    say(`step ${i + 1}/${scenario.steps.length}: ${step.action}${step.name ? ` ${step.name}` : step.prefab ? ` ${step.prefab}` : ''}`)
    try {
      await run(step)
    } catch (e) {
      // what the screen showed when it failed is the first thing to look at
      for (const [name, win] of Object.entries(windows)) {
        await shot(win, `failed-step-${i + 1}-${name}`, { settle: false }).catch((err) => say(`no ${name} screenshot of the failure: ${err.message}`))
      }
      throw new Error(`step ${i + 1} (${step.action}): ${e.message}`)
    }
  }
} catch (e) {
  failed = true
  say(`FAILED: ${e.message}`)
} finally {
  // what the end of an assistant turn does, so a mobile playtest does not outlive the run
  if (windows.host !== undefined) {
    await frame(windows.host)
      .then((f) => cdp.evaluate(f, () => window.__dclEditorAutomation?.finish()))
      .catch((e) => say(`could not end the editor's run: ${e.message}`))
  }
  await stopAll()
  cdp?.close()
}
process.exit(failed ? 1 : 0)
