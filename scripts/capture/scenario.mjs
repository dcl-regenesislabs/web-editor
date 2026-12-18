// The capture scenario (SKILL.md, "Capture a feature's screenshots"), read into a list of steps the
// driver runs in order. Pure: no browser, no files, so a bad scenario fails before anything starts.

const ACTIONS = ['place', 'set', 'tool', 'play', 'stop', 'guest', 'move', 'aim', 'click', 'key', 'wait', 'waitFor', 'shot']
const WINDOWS = ['host', 'guest']
const KEYS = ['E', 'F']
const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

function fail(where, message) {
  throw new Error(`${where}: ${message}`)
}

function record(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function point(value, where) {
  if (!record(value) || !['x', 'y', 'z'].every((k) => typeof value[k] === 'number' && Number.isFinite(value[k]))) {
    fail(where, 'a point is {"x": …, "y": …, "z": …} in metres from the scene\'s base parcel corner')
  }
  return { x: value.x, y: value.y, z: value.z }
}

function text(value, where, what) {
  if (typeof value !== 'string' || value.trim() === '') fail(where, `${what} must be text`)
  return value.trim()
}

function windowOf(step, where) {
  const window = step.window ?? 'host'
  if (!WINDOWS.includes(window)) fail(where, `window is "host" or "guest"`)
  return window
}

function fraction(value, where) {
  if (typeof value !== 'number' || !(value >= 0 && value <= 1)) fail(where, 'click takes [x, y], each a fraction of the window from 0 to 1')
  return value
}

function ms(value, where, max) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max) fail(where, `a time in ms from 0 to ${max}`)
  return value
}

function step(raw, index) {
  const where = `steps[${index}]`
  if (!record(raw)) fail(where, 'each step is an object')
  const actions = ACTIONS.filter((action) => Object.hasOwn(raw, action))
  if (actions.length !== 1) fail(where, `name exactly one of ${ACTIONS.join(', ')}`)
  const [action] = actions
  switch (action) {
    case 'place': {
      const out = { action, prefab: text(raw.place, where, 'place (the prefab, e.g. "leaderboard")') }
      if (raw.name !== undefined) out.name = text(raw.name, where, 'name')
      if (raw.position !== undefined) out.position = point(raw.position, where)
      if (raw.params !== undefined) {
        if (!record(raw.params)) fail(where, 'params is an object of param names to values')
        out.params = raw.params
      }
      return out
    }
    case 'set':
      if (!record(raw.params)) fail(where, 'set names the entity; params is an object of param names to values')
      return { action, entity: text(raw.set, where, 'set (the entity)'), params: raw.params }
    case 'tool':
      // any of the assistant's tools by name, e.g. write_file then build to put a script of your own in the scene
      if (raw.args !== undefined && !record(raw.args)) fail(where, "args is an object of the tool's arguments")
      return { action, tool: text(raw.tool, where, 'tool (an assistant tool, e.g. "write_file")'), args: raw.args ?? {} }
    case 'play':
    case 'stop':
      return { action }
    case 'guest': {
      if (raw.guest !== true && !record(raw.guest)) fail(where, 'guest is true, or {"at": point} to put the guest there')
      return { action, ...(record(raw.guest) && raw.guest.at !== undefined ? { at: point(raw.guest.at, where) } : {}) }
    }
    case 'move':
      return { action, window: windowOf(raw, where), to: point(raw.move, where) }
    case 'aim':
      // only the editor's player: the guest window has no editor to turn its camera
      if (raw.window !== undefined && raw.window !== 'host') fail(where, 'aim turns the host player only')
      return { action, at: point(raw.aim, where), ...(raw.from === undefined ? {} : { from: point(raw.from, where) }) }
    case 'click': {
      if (!Array.isArray(raw.click) || raw.click.length !== 2) fail(where, 'click takes [x, y], each a fraction of the window from 0 to 1')
      return { action, window: windowOf(raw, where), x: fraction(raw.click[0], where), y: fraction(raw.click[1], where) }
    }
    case 'key':
      if (!KEYS.includes(raw.key)) fail(where, `key is one of ${KEYS.join(', ')}`)
      return { action, key: raw.key, ms: raw.ms === undefined ? 200 : ms(raw.ms, where, 5000) }
    case 'wait':
      return { action, ms: ms(raw.wait, where, 60_000) }
    case 'waitFor':
      return { action, hud: text(raw.waitFor, where, 'waitFor (HUD text)'), ms: raw.ms === undefined ? 10_000 : ms(raw.ms, where, 60_000) }
    case 'shot': {
      const name = text(raw.shot, where, 'shot (the file name)')
      if (!NAME.test(name)) fail(where, 'a shot name is letters, digits, dot, dash or underscore')
      return { action, name, window: windowOf(raw, where) }
    }
  }
  return fail(where, 'unknown step')
}

export function parseScenario(raw) {
  if (!record(raw)) fail('scenario', 'a JSON object with scene and steps')
  const scene = raw.scene ?? {}
  if (!record(scene)) fail('scene', 'an object')
  // the editor dropped its starter picker: every new scene is Blank
  if (scene.template !== undefined) fail('scene', 'template is gone: every new scene starts from Blank')
  const out = {
    scene: {
      player: scene.player === undefined ? 'Host' : text(scene.player, 'scene', 'player')
    },
    steps: []
  }
  if (!Array.isArray(raw.steps) || raw.steps.length === 0) fail('steps', 'a list of at least one step')
  out.steps = raw.steps.map(step)
  const names = out.steps.filter((s) => s.action === 'shot').map((s) => s.name)
  const twice = names.find((name, i) => names.indexOf(name) !== i)
  if (twice !== undefined) fail('steps', `two shots are called "${twice}"`)
  const guestAt = out.steps.findIndex((s) => s.action === 'guest')
  if (out.steps.filter((s) => s.action === 'guest').length > 1) fail('steps', 'one guest per scenario')
  out.steps.forEach((s, i) => {
    if (s.window === 'guest' && (guestAt === -1 || i < guestAt)) fail(`steps[${i}]`, 'uses the guest window before a guest step opened it')
  })
  return out
}

// Scene-local metres (from the base parcel's corner, as the inspector shows a root entity) to the
// world metres the editor's requests and the engine's console take.
export function toWorld(local, base) {
  const [px, py] = String(base).split(',').map(Number)
  if (!Number.isFinite(px) || !Number.isFinite(py)) throw new Error(`scene.json has no readable base parcel ("${base}")`)
  return { x: px * 16 + local.x, y: local.y, z: py * 16 + local.z }
}
