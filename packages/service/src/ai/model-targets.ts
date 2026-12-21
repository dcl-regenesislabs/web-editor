export const NEAR_SPAWN_ALONE = 'Use nearSpawn alone for one new model.'

function latch() {
  let open!: () => void
  const ready = new Promise<void>(resolve => { open = resolve })
  return { ready, open }
}

// One order can replace several stand-ins. Names are reserved before placement gives them entity IDs.
export function modelTargets() {
  type Target = {
    id?: string
    order: { inspectedEarly: boolean }
    visible: ReturnType<typeof latch>
    finished: ReturnType<typeof latch>
    reviewing: boolean
  }
  const pending = new Map<string, Target>()
  function find(entity: string) {
    const key = entity.trim().toLowerCase()
    for (const [name, target] of pending) {
      if (target.id === key || name.trim().toLowerCase() === key) return target
    }
  }
  return {
    names: () => [...pending.keys()],
    has: (name: string) => pending.has(name),
    reserve(names: string[]) {
      const order = { inspectedEarly: false }
      for (const name of names) {
        pending.set(name, { order, visible: latch(), finished: latch(), reviewing: false })
      }
    },
    identify(ids: Map<string, string>) {
      for (const [name, id] of ids) {
        const target = pending.get(name)
        if (target) target.id = id
      }
    },
    wait: (entity: string) => find(entity)?.visible.ready,
    exported(name: string) {
      const target = pending.get(name)
      if (target) {
        target.reviewing = true
        target.visible.open()
      }
    },
    inspection(entity?: string) {
      const target = entity === undefined ? undefined : find(entity)
      if (target?.reviewing) target.order.inspectedEarly = true
      const standIns = [...pending].filter(([, item]) => !item.reviewing).map(([name]) => name)
      return { preliminary: !!target?.reviewing, standIns, inProgress: pending.size > 0 }
    },
    beforeBuild() {
      const remaining = [...pending.values()].filter(target => target.order.inspectedEarly)
      return remaining.length ? Promise.all(remaining.map(target => target.finished.ready)) : undefined
    },
    release(names = [...pending.keys()]) {
      for (const name of names) {
        const target = pending.get(name)
        target?.visible.open()
        target?.finished.open()
        pending.delete(name)
      }
    }
  }
}
