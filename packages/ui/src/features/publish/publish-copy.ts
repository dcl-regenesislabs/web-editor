// What publishing is about to do to a world, as sentences.
//
// They live here rather than in the modal because they are the product of the
// pre-flight, not of a layout: "1 scene" vs "n scenes", "replaces it" vs
// "replaces them", and whether the scene standing on our parcels is ours. A
// sentence in a .tsx is a sentence nothing can test.
import type { PublishCause } from '@dcl-editor/contract'
import { formatAgo, plural, sceneTitle } from '../../lib/format'
import type { WorldEntry } from '../worlds/inventory'
import { newestScene } from '../worlds/scene-label'
import type { Footprint, OccupyingScene } from './publish-conflict'
import type { BuildProblem } from './publish-error'

export const SIGN_IN_TO_PUBLISH = 'Sign in to publish'
export const UNSAVED_BEFORE_PUBLISH = 'The scene could not be saved, so publishing now would leave out the latest edits. Try publishing again.'
// the wallet belongs to the page the editor runs in, so there is no sign-in to offer here
export const SIGNED_OUT_NOTE =
  'Publishing needs you signed in to Decentraland. Go back to Decentraland and sign in, then open Create again: your scenes stay on this device.'
export const CONFLICT_HEADING = 'A scene is already on these parcels'
export const MOVE_UNAVAILABLE = "Couldn't find free parcels for this scene."

// ---- headlines ----
//
// Every state of the dialog owns exactly one headline, because the shared body
// (ds StateBlock) requires one. Before that, the refusals — the most
// consequential screens in the flow — had none, and read as a stray dim
// sentence floating under an exclamation mark. The words are the approved
// messages' own rather than written fresh, so no new product vocabulary enters
// through a layout fix.
//
// Taken OUT of those messages, not copied from them: a headline and a note that
// both open with the same clause put one sentence on screen twice, in two type
// sizes, a line apart. Each note below carries only what its headline does not.
export const NO_NAME_HEADING = "You don't own a Decentraland NAME yet"
export const NO_NAME_NOTE =
  'A NAME is a Decentraland name you own, like yourname.dcl.eth. Every NAME has a world of its own, and that world is where a scene is published. The owner of a world can also let your wallet publish to theirs.'
export const NO_NAME_SHARED_NOTE =
  'Until you have one, publish to a shared world: you get a corner of a world others publish to as well, and a link to your scene there. With a NAME of your own, the whole world is yours.'
// what the dialog calls a shared world before the service has named one
export const SHARED_WORLD = 'a shared world'
export const WORLDS_FAILED_HEADING = "Couldn't load your worlds"

export function sceneHeadline(title: string): string {
  return `Publishing “${title}”`
}

// What players see of a scene before they enter it, said only when it is missing, with what to ask the
// assistant for it. `title` is the placeholder still in use, or null when the scene has a name of its own.
export interface ListingGap {
  line: string
  ask: string
}
export function listingGap(title: string | null, thumbnail: boolean): ListingGap | null {
  const name = title === null ? null : title.trim() === '' ? 'has no name' : `is still called “${title.trim()}”`
  const missing = [name, thumbnail ? null : 'has no thumbnail'].filter((part) => part !== null)
  if (missing.length === 0) return null
  return {
    line: `Your scene ${missing.join(' and ')}. Players see ${missing.length === 2 ? 'both' : 'it'} before they enter.`,
    // the name is the creator's to pick, and the thumbnail carries it, so it comes first
    ask: name === null ? 'Make a thumbnail for this scene'
      : thumbnail ? 'Suggest three names for this scene, and use the one I pick'
        : 'Suggest three names for this scene. When I pick one, use it and make the thumbnail with it'
  }
}
export const LISTING_WHERE = 'You can change this in Scene settings.'
export const ASK_ASSISTANT = 'Ask the assistant'

// A publish that failed on the scene itself, too big or not building, fails the same way until the scene changes,
// and where the assistant is all a creator has, it is the one that can change it. The request goes out as the
// creator's own words: what happened, and what must stay. How is the assistant's to work out.
export const FIX_WITH_ASSISTANT = 'Ask the assistant to fix it'
const MAX_ASKED_PROBLEMS = 20
export function fixAsk(cause: PublishCause | null, message: string, problems: BuildProblem[]): string | null {
  if (cause === 'too-large') return `Publishing failed: ${message} Make the scene fit, and keep how it looks and plays.`
  if (cause !== 'build') return null
  const lines = problems.slice(0, MAX_ASKED_PROBLEMS).map((p) => `- ${p.path}:${p.line} ${p.message}`)
  return ['Publishing failed because the scene does not build. Fix it.', ...lines].join('\n')
}

export function unreadableWorldHeading(world: string): string {
  return `Couldn't check what's in ${world}`
}

// The pre-flight had no rendering of its own: confirming a move dropped the
// review and left `checking` falling through to the world picker, so the dialog
// appeared to rewind to the start. It is a step of the same job as building and
// uploading, and now says so.
export function checkingHeadline(world: string): string {
  return `Checking ${world}`
}
export const CHECKING_NOTE = "Reading what's already on your parcels."
export const BUILDING_NOTE = 'Bundling code and assets — this can take a minute the first time.'
export const UPLOADING_NOTE = 'Sending your scene to Decentraland. Almost there…'
export const SIGNING_NOTE = 'Decentraland is asking you to confirm. Check the world and the wallet, then sign.'
export const SIGNING_STEP = 'Confirm in Decentraland'
export const PUBLISHED_AT = 'It is live at'
export const MOBILE_SCAN_NOTE = 'Scan with your phone to play it in the Decentraland mobile explorer.'


export function publishingHeadline(world: string): string {
  return `Publishing to ${world}`
}

// The ✕ hides a running publish rather than stopping it. That consequence is
// taught twice in copy — the ✕'s own tooltip and this caption — and never with a
// second button that does what the ✕ already does.
export const KEEPS_PUBLISHING = 'Publishing continues if you close this.'
export const STOP_PUBLISHING = 'Stop publishing?'
// A disclosure header is a label, not a verb: "Show details" was the string that
// made a collapsible section read as a call to action beside the real ones.
export const BUILD_LOG = 'Build log'

export function pickTimeLine(world: string, total: number, at: string | null): string {
  const has = `${world} already has ${plural(total, 'scene')}.`
  return at === null ? has : `${has} Yours goes to ${at}.`
}

// `title` is null when the job on screen belongs to a DIFFERENT scene folder
// than the one that opened the dialog — publishing is a module singleton, so the
// modal can legitimately be showing someone else's job, and naming this scene in
// its sentence would be a lie. The named form is unchanged.
export function conflictConsequence(title: string | null, world: string, count: number): string {
  const what = count === 1 ? 'it' : 'them'
  if (title === null) return `Publishing your scene to ${world} replaces ${what}.`
  return `Publishing “${title}” to ${world} replaces ${what}.`
}

export function scopeLine(world: string): string {
  return `The rest of ${world} stays live. Only scenes on the same parcels are replaced.`
}

export function recoveryLine(scenes: OccupyingScene[]): string {
  const first = scenes[0]
  if (scenes.length === 1 && first !== undefined) {
    return `To bring “${sceneTitle(first.title)}” back you'd publish it again from its own project folder.`
  }
  return "To bring them back you'd publish each again from its own project folder."
}

export function moveLine(to: Footprint): string {
  return `Your scene moves to ${to.base} · ${plural(to.parcels.length, 'parcel')}. This is saved in scene.json.`
}

// A move has to land on ground we know is free, and a world we could not read
// has no free ground we can name. Saying so beats proposing the parcels the
// scene is already colliding on.
export function moveUnreadableLine(world: string): string {
  return `Couldn't read what's in ${world}, so there's nowhere safe to move to. Try again in a moment.`
}

export function successLine(title: string | null, at: string, world: string, total: number): string {
  const lead = title === null ? 'Your scene is' : `“${title}” is`
  return `${lead} live at ${at}. ${world} now has ${total} scenes.`
}

// The success sentence for a world we could not count: it says what changed for
// visitors instead of where the scene landed.
export function successFallbackLine(title: string | null): string {
  const lead = title === null ? 'Your scene is' : `“${title}” is`
  return `${lead} now what visitors see at your world.`
}

// The rest of `unreadableWorldHeading`'s sentence: publishing is still allowed,
// and this is what it does when we could not read the world first.
export const UNREADABLE_CONSEQUENCE = 'Publishing adds your scene without removing anything already there.'

export const UNREADABLE_FOOTPRINT =
  "Couldn't read which parcels this scene stands on, so nothing was published. Check the parcels and spawn points in scene.json."

export function leaseChangedMessage(world: string): string {
  return `${world} changed while you were reviewing it. Nothing was published. Take another look.`
}

export function parcelPermissionMessage(world: string, parcel: string): string {
  return `This wallet can't publish to ${parcel} in ${world}. Ask the world owner for permission on those parcels.`
}

export function worldPermissionMessage(world: string): string {
  return `You don't have permission to publish to ${world} — ask the world owner to add your wallet to its deployment list.`
}

// 0x1234…abcd — long enough to recognise a wallet, short enough to read.
function shortWallet(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address
}

export interface ConflictRow {
  key: string
  line: string
  by: string | null // set only when someone else published it
}

export function conflictRows(scenes: OccupyingScene[], wallet: string | null): ConflictRow[] {
  const mine = wallet?.toLowerCase() ?? null
  return scenes.map((s, i) => {
    const ago = s.timestamp !== null ? ` · published ${formatAgo(s.timestamp)}` : ''
    const by = s.deployer?.toLowerCase() ?? null
    return {
      key: s.entityId ?? `${s.base ?? 'scene'}-${i}`,
      line: `“${sceneTitle(s.title)}” · ${plural(s.parcels.length, 'parcel')}${ago}`,
      by: by !== null && by !== mine ? `Published by ${shortWallet(by)} — not you.` : null
    }
  })
}

// A world's line in the picker. A world holding several scenes is not described
// by any one of them — that sentence read as "publishing replaces this", which
// with --multi-scene is only ever true of the parcels we land on. Where one
// scene IS named it is the newest, never the head of the list: the scenes arrive
// created_at ASC, so the head is the world's oldest scene.
export function worldRowLine(w: WorldEntry): string {
  if (!w.sceneCount.known) return "Couldn't read this world"
  if (w.sceneCount.total === 0) return 'Empty'
  const newest = newestScene(w.scenes)
  // formatAgo(null) is the empty string, and "3 scenes · updated " reads as a
  // sentence someone forgot to finish.
  const ago = formatAgo(newest?.timestamp ?? null)
  if (w.sceneCount.total === 1 && newest !== null) {
    const name = sceneTitle(newest.title)
    return ago === '' ? `Live: ${name}` : `Live: ${name} · ${ago}`
  }
  const count = plural(w.sceneCount.total, 'scene')
  return ago === '' ? count : `${count} · updated ${ago}`
}
