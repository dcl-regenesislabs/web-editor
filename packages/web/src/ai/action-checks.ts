import { object } from '@dcl-editor/contract'
import { inspectModel } from '@ui/model-info'
import { COMPOSITE_CANDIDATES, parseSceneJson } from '../shell/scene-json'

interface Task {
  id: string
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

// Follow every affordable choice on small exchanges. Only report a lock if all routes fail.
function lockedTasks(tasks: Task[]): Task[] {
  const obvious = optimisticLocks(tasks)
  if (tasks.length > 16 || !tasks.some(t => t.needs && t.spend)) return obvious
  const keys = [...new Set(tasks.flatMap(t => [t.needs, t.gives]).filter(Boolean))]
  const rules = tasks.map(t => ({ ...t, from: keys.indexOf(t.needs), to: keys.indexOf(t.gives) }))
  const unseen = new Set(tasks)
  const queue = [{ used: 0, balances: keys.map(() => 0) }]
  const visited = new Set<string>()
  for (const state of queue) {
    for (const [i, t] of rules.entries()) {
      if (state.used & (1 << i) || (t.from >= 0 && state.balances[t.from] < t.cost)) continue
      unseen.delete(tasks[i])
      if (!unseen.size) return []
      if (t.to < 0) continue
      const balances = state.balances.slice()
      const spend = t.spend && t.from >= 0
      if (spend) balances[t.from] -= t.cost
      balances[t.to] = !t.once && !spend ? Infinity : balances[t.to] + t.amount
      const used = t.once ? state.used | (1 << i) : state.used
      const key = [used, ...balances].join(',')
      if (visited.has(key)) continue
      if (visited.size >= 2048) return obvious
      visited.add(key)
      queue.push({ used, balances })
    }
  }
  return [...unseen]
}

export function actionChecks(files: ReadonlyMap<string, Uint8Array>, permission: boolean | null) {
  const path = COMPOSITE_CANDIDATES.find(p => files.has(p))
  const scene = path && parseSceneJson(files.get(path))
  if (!scene || !Array.isArray(scene.components)) return { checked: false }
  const issues: string[] = []
  const tasks: Task[] = []
  let held = 0
  const clips = new Map<string, boolean>()
  for (const component of scene.components) {
    if (!object(component) || component.name !== 'asset-packs::Script' || !object(component.data)) continue
    for (const [id, record] of Object.entries(component.data)) {
      const rows = object(record) && object(record.json) ? record.json.value : null
      if (!Array.isArray(rows)) continue
      for (const row of rows) {
        if (!object(row) || typeof row.path !== 'string') continue
        const match = /^(custom\/[^/]+)\/scripts\/(work-station|task-point)\.ts$/.exec(row.path)
        if (!match) continue
        const params = parameters(row.layout)
        if (!params) {
          issues.push('#' + id + ' has unreadable script settings')
          continue
        }
        if (match[2] === 'task-point') {
          const scope = entry(params.shared) === true ? 'team' : 'player'
          const key = (v: unknown) => typeof v === 'string' && v.trim() ? scope + '/' + v.trim().toLowerCase() : ''
          const cost = entry(params.cost) ?? 1
          const amount = entry(params.amount) ?? 1
          if (typeof cost !== 'number' || !Number.isSafeInteger(cost) || cost < 1 ||
            typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount < 1) {
            issues.push('#' + id + ' needs a positive whole cost and reward amount')
            continue
          }
          tasks.push({ id, needs: key(entry(params.requires)), cost, gives: key(entry(params.gives)),
            amount, once: entry(params.once) !== false, spend: entry(params.spend) === true })
        } else if (entry(params.mode) === 'hold to work') {
          held++
          const motion = entry(params.workAnimation)
          if (motion !== 'chop' && motion !== 'stir') {
            issues.push('#' + id + ' has no station motion. Bind suitable avatar motion here or in a custom script.')
            continue
          }
          if (permission !== true) issues.push('#' + id + ' needs avatar emote permission')
          const file = match[1] + '/emotes/' + (motion === 'chop' ? 'Chop' : 'Stir') + '_emote.glb'
          if (!clips.has(file)) {
            const bytes = files.get(file)
            try {
              clips.set(file, !!bytes && inspectModel(bytes).clipDetails.some(c => c.tracks > 0 && !!c.keyframes))
            } catch {
              clips.set(file, false)
            }
          }
          if (!clips.get(file)) issues.push('#' + id + ' needs a readable animation in ' + file)
        }
      }
    }
  }
  for (const t of lockedTasks(tasks)) {
    issues.push('#' + t.id + ' needs ' + t.cost + ' ' + t.needs + '. Check for a reachable source in the same scope.')
  }
  return { checked: true, held, tasks: tasks.length, issues: issues.slice(0, 12), issueCount: issues.length }
}
