import { Type, type Static } from 'typebox'

const name = Type.String({ minLength: 1, pattern: '\\S', maxLength: 100 })
const positive = Type.Number({ exclusiveMinimum: 0 })
const count = Type.Integer({ minimum: 1 })
const detail = Type.String({ minLength: 1, pattern: '\\S' })

const clip = Type.String({
  minLength: 1, maxLength: 64, pattern: '\\S',
  description: 'Target GLB animation. Use walk when native travel triggers it, world for automatic events. Direct interaction requires a player motion. Omit for ui.'
})

export const BINDINGS = Type.Object({
  owner: Type.Union([Type.Literal('server'), Type.Literal('local')], {
    description: 'Who decides gameplay outcomes. Use server by default, even for one player arriving first. Use local only for explicitly solo play or a scene without authoritativeMultiplayer.'
  }),
  targets: Type.Array(name, { uniqueItems: true, description: 'Exact scene, model or actor names including any equipment.' }),
  starter: Type.Optional(name),
  actions: Type.Array(Type.Object({
    id: name, target: name, input: detail, result: detail,
    via: detail, tool: Type.Optional(name), motion: Type.Optional(detail), contact: Type.Optional(detail),
    avatar: Type.Optional(Type.Union([
      Type.Literal('clip'), Type.Literal('chop'), Type.Literal('stir'), Type.Literal('mine'),
      Type.Literal('walk'), Type.Literal('ui'), Type.Literal('world'), Type.Literal('native')
    ], {
      description: 'Defaults to clip on the player, including direct equipment controls in an overhead view. Work Station supports chop/stir and Resource Node mine. Use walk for ordinary travel, ui for menu commands, world for automatic events. native is legacy only.'
    })),
    feedback: Type.Optional(detail), clip: Type.Optional(clip), cancel: Type.Optional(detail)
  }), { minItems: 1, description: 'Each action or reaction needs id, target, input (trigger), via (kit slug, script or runtime:module) and result (game state change). For physical actions also give motion, contact, feedback (immediate cue) and cancel. Use avatar:clip for a wipeout or death. Name equipment as tool.' }),
  race: Type.Optional(Type.Object({
    payout: positive, goal: positive, sale: name, work: name,
    workSeconds: positive, tripSeconds: Type.Number({ minimum: 0 }),
    maxTrips: Type.Optional(count),
    upgrade: Type.Optional(Type.Object({
      buy: name, grants: name, price: positive, workSeconds: positive, detourSeconds: Type.Number({ minimum: 0 })
    }))
  }, { description: 'Only for first-to-balance races with one sale per trip and round-local equipment. Reference action IDs. tripSeconds excludes work.' }))
}, { description: 'Shared source for scripts, art and HUD. Do not repeat values elsewhere.' })

export type Bindings = Static<typeof BINDINGS>

export function physicalActionHint(id: string): string {
  return id + ' describes physical work. Supply motion, contact, feedback and cancel. Use avatar:clip with avatarMotions or a matching work prefab.'
}

export function bindingIssue({ targets, starter, actions, race, owner }: Bindings): string | undefined {
  const ids = new Map(actions.map(action => [action.id, action]))
  if (ids.size !== actions.length) return 'Use distinct action IDs.'
  if (starter && !targets.includes(starter)) return 'Missing starter target ' + starter
  for (const action of actions) {
    if (owner === 'local' && action.via === 'builtin:wallet') return 'Wallet balances require server ownership.'
    if (!targets.includes(action.target)) return action.id + ' needs target ' + action.target
    if (action.tool && !targets.includes(action.tool)) return action.id + ' needs tool ' + action.tool
    if (action.tool && (!action.motion || !action.contact)) return physicalActionHint(action.id)
    if ((action.tool || ['chop', 'stir', 'mine'].includes(action.avatar ?? '')) && /^(?:robot|fistpump|dance\d*)$/i.test(action.motion?.trim() ?? '')) return action.id + ' needs a work motion.'
  }
  if (!race) return
  const { sale, work, upgrade, maxTrips, payout, goal } = race
  const task = ids.get(work)
  if (!task || !ids.has(sale) || sale === work) return 'Reference distinct work and sale action IDs.'
  if (task.tool && starter !== task.tool) return 'Equip ' + task.tool + ' as starter for ' + work
  if (maxTrips && maxTrips * payout < goal) return 'Even saving every payout cannot reach the goal.'
  if (!upgrade) return
  const buy = ids.get(upgrade.buy)
  if (!buy || buy === task || buy.id === sale || !targets.includes(upgrade.grants)) return 'Give the upgrade its own purchase action and a declared reward.'
  if (buy.via === 'builtin:shop') return 'Shop persists upgrades. Use a round-local purchase handler for this race.'
  if (Math.ceil(upgrade.price / payout) >= Math.ceil(goal / payout)) return 'The race ends before the upgrade can be bought.'
  if (upgrade.workSeconds >= race.workSeconds) return 'A speed upgrade must reduce work time.'
}

export function balanceNote(race: Bindings['race']): string {
  if (!race) return ''
  const { payout, goal, tripSeconds, workSeconds, upgrade, maxTrips } = race
  const trips = Math.ceil(goal / payout)
  const baseline = trips * (tripSeconds + workSeconds)
  let note = 'Estimated saving route ' + trips + ' trips, ' + baseline + ' s.'
  if (upgrade) {
    const early = Math.ceil(upgrade.price / payout)
    const total = Math.ceil((goal + upgrade.price) / payout)
    const buying = early * (tripSeconds + workSeconds) + upgrade.detourSeconds + (total - early) * (tripSeconds + upgrade.workSeconds)
    note += ' Buying after ' + early + ' trips takes ' + buying + ' s.'
    if (maxTrips && total > maxTrips) note += ' Spending makes the goal unreachable.'
    else if (buying >= baseline) note += ' No time advantage. Review the benefit or detour.'
  }
  return note
}
