// What the creator can reach on screen. The simple view is the chat alone, so a reply that points to a
// panel or waits for an import leads nowhere. The rule travels with the note rather than in the prompt:
// only turns in that view pay for it, and the prompt keeps describing the whole editor.
export interface EditorView {
  simple: boolean
  // the page offers the Advanced button (released pages offer it only with editor-features=advanced)
  canShowAll: boolean
}

export function buildViewNote(view: EditorView): string {
  if (!view.simple) return ''
  const ownFile = view.canShowAll
    ? 'say it needs the Advanced button at the top right, then Import files in the Assets panel'
    : 'say this page cannot import files'
  return '[Editor view] Simple: the creator sees this chat, the scene, Play, Phone and Publish, and no hierarchy, ' +
    'Inspector, Prefabs, Assets, code or settings panel' +
    (view.canShowAll ? ' (the Advanced button at the top right shows them).' : ', and this page cannot show them.') +
    ' Never send them to a panel, the Inspector, a script param or Scene settings to change something: change it ' +
    'yourself and name the values they can ask you to change. Never ask for an import or wait for one: use ' +
    `findModels, findSounds, findIcons or a model built in code. When only their own file will do (a logo, a photo), ${ownFile}, ` +
    'and offer what you can make instead. The scene\'s thumbnail can also be chosen from its menu in the scenes list.'
}
