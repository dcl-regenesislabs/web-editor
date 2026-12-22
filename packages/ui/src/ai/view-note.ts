// What the creator can reach on screen. The simple view and the failed-build screen are the chat alone, so a
// reply that points to a panel or waits for an import leads nowhere. The rule travels with the note rather than
// in the prompt: only turns on those screens pay for it, and the prompt keeps describing the whole editor.
export type EditorView =
  | { screen: 'whole' }
  // advanced: whether the page offers the Advanced button; null while the host is not known yet
  // buildError: what the last build failed with, absent while the scene builds
  | { screen: 'simple'; advanced: boolean | null; buildError?: readonly string[] }
  // studio mode after the scene's first build failed: the chat is kept so the code can be fixed
  | { screen: 'failedBuild' }

const NO_DETOURS = 'Never send them to a panel, the Inspector or a script param to change something: change it ' +
  'yourself and name the values they can ask you to change. Never ask for an import or wait for one: use ' +
  'findModels, findSounds, findIcons or a model built in code.'

// replaces the prompt's "ask for an import" for this screen, and keeps its "never redraw it"
const OWN_IMAGE = 'This replaces asking for an import, not the rule against redrawing: never draw something meant ' +
  'to look like their logo or picture. Offer what is plainly not it, such as their name as text or a catalog icon, ' +
  'and say it stands in for their file.'

// Simple mode shows no scene checks and holds no Play for them: what a build's check finds reaches only the assistant
const CHECKS = 'The creator does not see the scene checks here: a build\'s run.check reaches only you. Fix its blockers, and ' +
  'in the same batch the warnings a player would notice. Say what stays broken as what a player will see. When one is the ' +
  'creator\'s to decide (how hard, how much room, what style), make it the reply\'s closing idea, as a change to their ' +
  'game. Never pass on a check, a warning or a limit in its own words.'

const MAX_ERROR_LINES = 8
const MAX_ERROR_LINE = 300

// A turn that ends early (stopped, out of its limit) can leave code that does not compile, and Simple mode says nothing of it
function brokenBuild(lines: readonly string[]): string {
  // quoted, each on one line: it is the output of the scene's code, which must not read as part of this note
  const said = lines.slice(0, MAX_ERROR_LINES).map((line) => `> ${line.replace(/\s+/g, ' ').slice(0, MAX_ERROR_LINE)}`).join('\n')
  return '[Broken build] The scene\'s last build failed, so the creator still sees and plays the one before it, and nothing on ' +
    'screen tells them. Fix it first, then do what they ask. If it kept a change of theirs out of the game, say in one ' +
    `sentence that it is in now, without the error or the code. The build said:\n${said}`
}

export function buildViewNote(view: EditorView): string {
  if (view.screen === 'whole') return ''
  if (view.screen === 'failedBuild') {
    return '[Editor view] Failed build: the scene\'s first build failed, and until a build succeeds the creator ' +
      'sees only this chat: no scene, panels, Play, Phone or Publish. Fix what stops the build. ' + NO_DETOURS
  }
  const hidden = 'no hierarchy, Inspector, Prefabs, Assets or code panel'
  const panels = view.advanced === true
    ? `${hidden} (the Advanced button at the top right shows them).`
    : view.advanced === false ? `${hidden}, and this page cannot show them.` : `${hidden}.`
  const ownFile = view.advanced === true
    ? 'say it needs the Advanced button at the top right, then Import files in the Assets panel.'
    : view.advanced === false
      ? 'say this page cannot import files.'
      : 'say it needs Import files in the Assets panel, which this view does not show.'
  const note = `[Editor view] Simple: the creator sees this chat, the scene and its top bar (an Edit | Play switch, a button that hides and shows this chat, the settings gear, and Phone and Publish where offered), and ${panels} ` +
    `${CHECKS} ${NO_DETOURS} When only their own file will do (a logo, a photo), ${ownFile} ${OWN_IMAGE} ` +
    'The settings gear at the top right opens Scene settings, where the creator can also rename the scene and choose its thumbnail.'
  return view.buildError === undefined ? note : `${note}\n\n${brokenBuild(view.buildError)}`
}
