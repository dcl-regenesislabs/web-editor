import { searchWords } from '../ai/model-search'
import type { AvatarAnimation } from '.'

// Every Creator Hub clip is tagged emote, animation and avatar: those words would match the whole catalog.
const STOP = new Set(['a', 'an', 'the', 'of', 'to', 'and', 'or', 'with', 'for', 'from', 'on', 'in', 'at', 'is',
  'avatar', 'animation', 'emote', 'clip', 'player', 'pose', 'motion'])

// What a game asks for in its own words, against how the clips are described. "hit" and "attack" stay apart:
// being hit is not hitting.
const SAME = [
  ['hit', 'hurt', 'damage', 'flinch', 'struck', 'pain', 'injure'],
  ['die', 'death', 'dead', 'ko', 'knockout', 'defeat', 'faint', 'kill'],
  ['attack', 'punch', 'swing', 'slash', 'strike', 'melee', 'fight', 'combat'],
  ['win', 'victory', 'celebrate', 'cheer', 'fistpump', 'winner'],
  ['greet', 'hello', 'hi', 'wave', 'welcome'],
  ['sit', 'seat', 'seated', 'chair'],
  ['grab', 'pick', 'pickup', 'collect', 'take', 'loot', 'gather'],
  ['press', 'button', 'switch'],
  ['swim', 'water'],
  ['sad', 'cry', 'lose', 'loser'],
  ['throw', 'toss', 'grenade'],
  ['shoot', 'blast', 'blaster'],
  ['dance', 'party'],
  ['work', 'craft', 'build']
].map((group) => group.map((word) => searchWords(word)[0]))

const alternatives = (word: string): string[] => [...new Set([word, ...SAME.filter((group) => group.includes(word)).flat()])]

type Indexed = [string[], number][]
const index = new WeakMap<AvatarAnimation, Indexed>()

function indexed(entry: AvatarAnimation): Indexed {
  let fields = index.get(entry)
  if (fields === undefined) {
    const id = entry.source === 'built-in' ? searchWords(entry.id.replace(/([a-z])([A-Z])/g, '$1 $2')) : []
    fields = [[[...searchWords(entry.name), ...id], 3], [entry.tags.flatMap(searchWords), 2], [searchWords(entry.category), 1], [searchWords(entry.description), 1]]
    index.set(entry, fields)
  }
  return fields
}

// Whole words with their synonyms, ranked by how many of the query's words a clip answers: a query with a word
// nothing has ("reload gun") still finds what fits the rest. No usable word lists the catalog as it is.
export function searchAnimations(entries: readonly AvatarAnimation[], query: string): AvatarAnimation[] {
  const wanted = [...new Set(searchWords(query).filter((word) => word.length > 1 && !STOP.has(word)))]
  if (wanted.length === 0) return [...entries]
  const scored = entries.map((entry, order) => {
    const fields = indexed(entry)
    let matched = 0
    let score = 0
    for (const word of wanted) {
      const words = alternatives(word)
      // the word itself counts over a synonym, so "hammer" ranks Whack's hammer over a crafting clip
      const hit = fields.reduce((sum, [field, weight]) => sum + (field.includes(word) ? weight * 2 : words.some((w) => field.includes(w)) ? weight : 0), 0)
      if (hit > 0) matched++
      score += hit
    }
    return { entry, matched, score, order }
  }).filter((s) => s.matched > 0)
  scored.sort((p, q) => q.matched - p.matched || q.score - p.score || p.order - q.order)
  return scored.map((s) => s.entry)
}
