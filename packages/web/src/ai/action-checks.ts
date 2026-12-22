import { object } from '@dcl-editor/contract'
import { nameKey } from '@scene/custom-components'
import { inspectModel } from '@ui/model-info'
import { COMPOSITE_CANDIDATES, parseSceneJson } from '../shell/scene-json'

interface Task {
  id: string
  scope: string
  name: string
  after: string
  choice: string
  finish: boolean
  replay: boolean
  afterWin: string
  needs: string
  cost: number
  gives: string
  amount: number
  once: boolean
  spend: boolean
}

function entry(value: unknown): unknown {
  return object(value) ? value.value : value
}

function parameters(layout: unknown): Record<string, unknown> | null {
  if (typeof layout !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(layout)
    return object(parsed) && object(parsed.params) ? parsed.params : null
  } catch {
    return null
  }
}

// Optimistic bound. Ignoring spending can miss an impossible combination, but never rejects a valid choice of route.
function optimisticLocks(tasks: Task[]): Task[] {
  const totals = new Map<string, number>()
  const waiting = new Map<string, Task[]>()
  const ready: Task[] = []
  for (const task of tasks) {
    if (!task.needs) ready.push(task)
    else {
      const group = waiting.get(task.needs) ?? []
      group.push(task)
      waiting.set(task.needs, group)
    }
  }
  for (const group of waiting.values()) group.sort((a, b) => b.cost - a.cost)
  while (ready.length) {
    const task = ready.pop()
    if (!task?.gives) continue
    const total = task.once ? (totals.get(task.gives) ?? 0) + task.amount : Infinity
    totals.set(task.gives, total)
    const group = waiting.get(task.gives)
    while (group?.length && group[group.length - 1].cost <= total) ready.push(group.pop()!)
  }
  return [...waiting.values()].flat()
}

interface Progress {
  used: number
  wins: number
  balances: number[]
  finished: boolean
  previous: number
  step: string
  incoming: number[]
  canFinish: boolean
}

function strandedRoute(states: Progress[]) {
  const winning = states.filter((s) => s.canFinish)
  for (const state of winning) {
    for (const i of state.incoming) {
      if (states[i].canFinish) continue
      states[i].canFinish = true
      winning.push(states[i])
    }
  }
  const index = states.findIndex((s) => !s.finished && !s.canFinish)
  if (index > 0) return route(states, index)
}

function route(states: Progress[], index: number, steps: string[] = []) {
  while (index > 0 && steps.length < 10) {
    steps.push(states[index].step)
    index = states[index].previous
  }
  if (index > 0) steps.push('…')
  return steps.reverse().join(' → ')
}

interface ProgressReport {
  endings: string[]
  limited: string[]
}

function lockedTasks(tasks: Task[], issues: string[], report: ProgressReport): Task[] {
  const obvious = optimisticLocks(tasks)
  const limited = () => {
    report.limited.push(tasks[0].scope)
    return obvious
  }
  if (tasks.length > 16) return limited()
  if (!tasks.some((t) => (t.needs && t.spend) || t.after || t.choice || t.afterWin || t.finish)) return obvious
  const keys = [...new Set(tasks.flatMap((t) => [t.needs, t.gives]).filter(Boolean))]
  const mask = (matches: (t: Task) => boolean) => tasks.reduce((bits, t, i) => (matches(t) ? bits | (1 << i) : bits), 0)
  const withEndings = tasks.some((t) => t.finish)
  const hasRisks = tasks.some((t) => t.choice || (t.needs && t.spend))
  let unwinnable = withEndings ? mask((t) => !!t.choice) : 0
  const rules = tasks.map((t) => ({
    ...t,
    from: keys.indexOf(t.needs),
    to: keys.indexOf(t.gives),
    unlock: t.afterWin ? mask((other) => other.name === t.afterWin && other.replay) : 0,
    prior: t.after ? mask((other) => other.name === t.after) : 0,
    alternatives: t.choice ? mask((other) => other !== t && other.choice === t.choice) : 0,
    remember:
      (t.once && (!!t.gives || (withEndings && t.spend && !!t.needs))) ||
      t.choice !== '' ||
      tasks.some((other) => !!other.after && other.after === t.name)
  }))
  const unseen = new Set(tasks)
  const unlocks = rules.reduce((all, rule) => all | rule.unlock, 0)
  const initial = { used: 0, wins: 0, balances: keys.map(() => 0), finished: false }
  const queue: Progress[] = [{ ...initial, previous: -1, step: '', incoming: [], canFinish: false }]
  const key = (s: typeof initial) => [s.wins, s.used, Number(s.finished), ...s.balances].join(',')
  const visited = new Map([[key(initial), 0]])
  for (const [current, state] of queue.entries()) {
    for (const [i, t] of rules.entries()) {
      if (t.afterWin && !(state.wins & t.unlock)) continue
      if (t.once && state.used & (1 << i)) continue
      if (state.used & t.alternatives || (t.after && !(state.used & t.prior))) continue
      if (t.from >= 0 && state.balances[t.from] < t.cost) continue
      const first = unseen.delete(tasks[i])
      if (t.finish) {
        if (first && report.endings.length < 6) report.endings.push(route(queue, current, ['#' + t.id]))
        state.canFinish = true
        unwinnable &= ~(state.used | (1 << i))
      }
      if (!unseen.size && !unwinnable && (!withEndings || !hasRisks)) return []
      const spend = t.spend && t.from >= 0
      if (!t.replay && t.to < 0 && !t.remember && !(withEndings && spend)) continue
      let next: typeof initial
      if (t.replay) {
        const wins = state.wins | ((1 << i) & unlocks)
        if (wins === state.wins) continue
        next = { ...initial, wins }
      } else {
        const balances = state.balances.slice()
        if (spend) balances[t.from] -= t.cost
        if (t.to >= 0) balances[t.to] = !t.once && !spend ? Infinity : balances[t.to] + t.amount
        const used = t.remember ? state.used | (1 << i) : state.used
        next = { used, balances, wins: state.wins, finished: state.finished || t.finish }
      }
      const id = key(next)
      let target = visited.get(id)
      if (target === undefined) {
        if (visited.size >= 2048) return limited()
        target = queue.length
        visited.set(id, target)
        const repeat = t.to >= 0 && !t.once && !spend
        const step = '#' + t.id + (t.replay ? ' → replay' : repeat ? ' (repeat as needed)' : '')
        queue.push({ ...next, previous: current, step, incoming: [], canFinish: false })
      }
      if (withEndings && !next.finished && !t.replay && current !== target) queue[target].incoming.push(current)
    }
  }
  tasks.forEach((t, i) => {
    if (unwinnable & (1 << i) && !unseen.has(t)) {
      issues.push(
        '#' + t.id + ' cannot lead to a finish. Check this choice’s rewards, prerequisites or alternate ending.'
      )
    }
  })
  if (withEndings && !unseen.size && !unwinnable) {
    const path = strandedRoute(queue)
    if (path)
      issues.push(
        'No Task Point finish remains after ' + path + '. Check spending, branch compatibility or a recovery action.'
      )
  }
  return [...unseen]
}

export function actionChecks(
  files: ReadonlyMap<string, Uint8Array>,
  permission: boolean | null,
  canTurn = false,
  plannedActions?: unknown,
  modelBuilds?: unknown,
  blockers: string[] = []
) {
  const work = Array.isArray(plannedActions) ? plannedActions.filter(object).filter(a =>
    a.avatar === 'chop' || a.avatar === 'stir' || a.avatar === 'mine') : []
  const path = COMPOSITE_CANDIDATES.find((p) => files.has(p))
  const scene = path && parseSceneJson(files.get(path))
  if (!scene || !Array.isArray(scene.components)) {
    if (work.length) blockers.push('Missing scene data for planned avatar work.')
    return { checked: false }
  }
  const issues: string[] = []
  const tasks: Task[] = []
  const labels = new Map<string, string>()
  const parents = new Map<string, string>()
  const sources = new Map<string, string>()
  const models = new Map<string, string[]>()
  for (const component of scene.components) {
    if (!object(component) || !object(component.data)) continue
    if (component.name !== 'core-schema::Name' && component.name !== 'core::Transform') continue
    for (const [id, record] of Object.entries(component.data)) {
      if (!object(record) || !object(record.json)) continue
      if (component.name === 'core-schema::Name' && typeof record.json.value === 'string')
        labels.set(id, record.json.value)
      if (component.name === 'core::Transform') parents.set(id, String(record.json.parent))
    }
  }
  for (const component of scene.components) {
    if (!object(component) || component.name !== 'core::GltfContainer' || !object(component.data)) continue
    for (const [id, record] of Object.entries(component.data)) {
      const parent = parents.get(id)
      if (!object(record) || !object(record.json) || typeof record.json.src !== 'string') continue
      sources.set(id, record.json.src)
      if (!parent) continue
      const group = models.get(parent) ?? []
      group.push(record.json.src)
      models.set(parent, group)
    }
  }
  let held = 0
  const clips = new Map<string, Set<string>>()
  function moving(file: string) {
    const cached = clips.get(file)
    if (cached) return cached
    const names = new Set<string>()
    clips.set(file, names)
    const bytes = files.get(file)
    if (bytes) {
      try {
        for (const c of inspectModel(bytes).clipDetails)
          if (c.tracks > 0 && c.keyframes && c.changing !== false) names.add(c.name)
      } catch {
        return names
      }
    }
    return names
  }
  const bound = new Map<string, string>()
  const equipment = new Map<string, string>()
  const pendingClips = new Map<string, string>()
  const planned = []
  if (Array.isArray(plannedActions)) {
    // the service names a build by its target's name or id; its stand-in has no clips yet
    const building = new Set((object(modelBuilds) && Array.isArray(modelBuilds.building) ? modelBuilds.building : [])
      .filter((name): name is string => typeof name === 'string').map(nameKey))
    const pending = (id: string): boolean => building.has(nameKey(id)) || building.has(nameKey(labels.get(id) ?? ''))
    for (const action of plannedActions) {
      if (!object(action) || typeof action.target !== 'string' || typeof action.id !== 'string') continue
      const matches = [...labels].filter(([, name]) => name === action.target)
      const id = matches.length === 1 ? matches[0][0] : undefined
      const target = id ? 'found' : matches.length ? 'ambiguous' : 'unconfirmed'
      const clip = action.clip
      if (!id || typeof clip !== 'string') {
        planned.push({ action: action.id, target })
        continue
      }
      const own = sources.get(id)
      const paths = [...(own ? [own] : []), ...(models.get(id) ?? [])]
      const animated = paths.some((file) => moving(file).has(clip))
      if (!animated && (pending(id) || [...parents].some(([child, parent]) => parent === id && pending(child)))) {
        pendingClips.set(id, clip)
        planned.push({ action: action.id, target, clip, animated: 'pending' })
        continue
      }
      if (!animated) issues.push(action.id + ' needs the moving clip ' + clip + ' on ' + action.target + ' or a direct child.')
      planned.push({ action: action.id, target, clip, animated })
    }
  }
  for (const component of scene.components) {
    if (!object(component) || component.name !== 'asset-packs::Script' || !object(component.data)) continue
    for (const [id, record] of Object.entries(component.data)) {
      const rows = object(record) && object(record.json) ? record.json.value : null
      if (!Array.isArray(rows)) continue
      for (const row of rows) {
        if (!object(row) || typeof row.path !== 'string') continue
        const match = /^(custom\/[^/]+)\/scripts\/(work-station|task-point|resource-node)\.ts$/.exec(row.path)
        if (!match) continue
        const params = parameters(row.layout)
        if (!params) {
          issues.push('#' + id + ' has unreadable script settings')
          continue
        }
        if (match[2] === 'resource-node') {
          const swing = entry(params.swingEmote) ?? 'emotes/Mine_emote.glb'
          if (work.length && swing === 'emotes/Mine_emote.glb' && moving(match[1] + '/' + swing).size) bound.set(id, 'mine')
          continue
        }
        const action = match[2] === 'task-point' ? 'successClip' : 'workClip'
        const clip = entry(params[action])
        if (typeof clip === 'string' && clip.trim()) {
          const children = models.get(id) ?? []
          if (action === 'workClip' && !['hold to work', 'timed'].includes(String(entry(params.mode))))
            issues.push('#' + id + ' needs held or timed work to trigger workClip.')
          const waiting = children.length <= 1 && pendingClips.get(id) === clip.trim()
          if (!waiting && children.length !== 1) issues.push('#' + id + ' needs exactly one direct GLB child for ' + action + '.')
          else if (!waiting && !moving(children[0]).has(clip.trim()))
            issues.push('#' + id + ' needs a moving clip named ' + clip.trim() + ' in ' + children[0])
          else if (action === 'workClip') equipment.set(id, clip.trim())
        }
        if (action === 'workClip' && !String(clip ?? '').trim() && models.has(id) &&
            ['hold to work', 'timed'].includes(String(entry(params.mode)))) {
          issues.push('#' + id + ' has no workClip on its equipment. Check for custom motion or bind a matching loop for moving parts.')
        }
        if (match[2] === 'task-point') {
          const scope = entry(params.shared) === true ? 'team' : 'player'
          const key = (v: unknown) => (typeof v === 'string' && v.trim() ? scope + '/' + v.trim().toLowerCase() : '')
          const cost = entry(params.cost) ?? 1
          const amount = entry(params.amount) ?? 1
          if (
            typeof cost !== 'number' ||
            !Number.isSafeInteger(cost) ||
            cost < 1 ||
            typeof amount !== 'number' ||
            !Number.isSafeInteger(amount) ||
            amount < 1
          ) {
            issues.push('#' + id + ' needs a positive whole cost and reward amount')
            continue
          }
          const finish = entry(params.finish) === true
          const replay = !!key(entry(params.replayVerb))
          if (replay && !finish) issues.push('#' + id + ' needs finish enabled to offer a replay.')
          tasks.push({
            id,
            scope,
            name: key(labels.get(id)),
            after: key(entry(params.after)),
            choice: key(entry(params.choice)),
            finish,
            replay: finish && replay,
            afterWin: key(entry(params.afterWin)),
            needs: key(entry(params.requires)),
            cost,
            gives: key(entry(params.gives)),
            amount,
            once: entry(params.once) !== false,
            spend: entry(params.spend) === true
          })
        } else if (entry(params.mode) === 'hold to work') {
          held++
          const motion = entry(params.workAnimation)
          if (motion !== 'chop' && motion !== 'stir') {
            issues.push('#' + id + ' has no station motion. Bind suitable avatar motion here or in a custom script.')
            continue
          }
          if (permission !== true) issues.push('#' + id + ' needs avatar emote permission')
          if (entry(params.faceWork) === true && !canTurn)
            issues.push('#' + id + ' needs ALLOW_TO_MOVE_PLAYER_INSIDE_SCENE to face the station. Otherwise disable faceWork.')
          const file = match[1] + '/emotes/' + (motion === 'chop' ? 'Chop' : 'Stir') + '_emote.glb'
          if (!moving(file).size) issues.push('#' + id + ' needs a readable animation with motion in ' + file)
          else bound.set(id, motion)
        }
      }
    }
  }
  for (const action of work) {
    const targets = [...labels].filter(([, name]) => name === action.target)
    if (targets.length !== 1 || bound.get(targets[0][0]) !== action.avatar)
      blockers.push(action.id + ' needs the ' + action.avatar + ' avatar motion enabled on ' + action.target + ' with its moving emote file.')
    else if (action.avatar !== 'mine' && action.clip && equipment.get(targets[0][0]) !== action.clip)
      blockers.push(action.id + ' needs workClip ' + action.clip + ' on the direct model child of ' + action.target + '.')
    if (!permission) blockers.push(action.id + ' needs ALLOW_TO_TRIGGER_AVATAR_EMOTE.')
  }
  const names = new Set<string>()
  for (const t of tasks) {
    const label = labels.get(t.id)?.trim().toLowerCase()
    if (label && names.has(label))
      issues.push('#' + t.id + ' has a duplicate Task Point name. Give each point a unique name.')
    if (label) names.add(label)
  }
  const blocked = new Set<Task>()
  const progress: ProgressReport = { endings: [], limited: [] }
  for (const scope of ['player', 'team']) {
    const group = tasks.filter((t) => t.scope === scope)
    for (const task of lockedTasks(group, issues, progress)) blocked.add(task)
  }
  for (const t of tasks) {
    if (t.after && !tasks.some((other) => other.name === t.after)) {
      issues.push('#' + t.id + ' needs a prior task named ' + t.after + ' in the same scope.')
    } else if (t.afterWin && !tasks.some((other) => other.name === t.afterWin && other.replay)) {
      issues.push('#' + t.id + ' needs a finish with replayVerb named ' + t.afterWin + ' in the same scope.')
    } else if (blocked.has(t)) {
      const requirements = [t.after, t.afterWin && 'an earlier win at ' + t.afterWin, t.needs && t.cost + ' ' + t.needs]
        .filter(Boolean)
        .join(' and ')
      issues.push(
        '#' +
          t.id +
          ' needs ' +
          requirements +
          '. Check for a reachable source in the same scope and compatible choices.'
      )
    }
  }
  return {
    checked: true,
    planned: planned.length ? planned : undefined,
    held,
    tasks: tasks.length,
    progress: tasks.length ? progress : undefined,
    issues: issues.slice(0, 12),
    issueCount: issues.length
  }
}
