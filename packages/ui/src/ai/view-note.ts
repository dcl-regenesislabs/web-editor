// What the creator can reach on screen. The simple view and the failed-build screen are the chat alone, so a
// reply that points to a panel or waits for an import leads nowhere. The rule travels with the note rather than
// in the prompt: only turns on those screens pay for it, and the prompt keeps describing the whole editor.
export type EditorView =
  | { screen: 'whole' }
  // advanced: whether the page offers the Advanced button; null while the host is not known yet
  | { screen: 'simple'; advanced: boolean | null }
  // studio mode after the scene's first build failed: the chat is kept so the code can be fixed
  | { screen: 'failedBuild' }

const NO_DETOURS = 'Never send them to a panel, the Inspector or a script param to change something: change it ' +
  'yourself and name the values they can ask you to change. Never ask for an import or wait for one: use ' +
  'findModels, findSounds, findIcons or a model built in code.'

// replaces the prompt's "ask for an import" for this screen, and keeps its "never redraw it"
const OWN_IMAGE = 'This replaces asking for an import, not the rule against redrawing: never draw something meant ' +
  'to look like their logo or picture. Offer what is plainly not it, such as their name as text or a catalog icon, ' +
  'and say it stands in for their file.'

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
  return `[Editor view] Simple: the creator sees this chat, the scene and its top bar (Play, the settings gear, and Phone and Publish where offered), and ${panels} ` +
    `${NO_DETOURS} When only their own file will do (a logo, a photo), ${ownFile} ${OWN_IMAGE} ` +
    'The settings gear at the top right opens Scene settings, where the creator can also rename the scene and choose its thumbnail.'
}
