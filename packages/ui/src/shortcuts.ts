// Keyboard shortcuts for the in-world editor — the same set the Creators Hub Pro
// desktop editor uses, mapped onto our actions. One source of truth: shortcutGroups()
// carries each shortcut's display combo + label (for the `?` cheatsheet overlay)
// and, when this module owns the key, a matcher + action.
//
// `useEditorShortcuts(setOpen)` installs the keydown handler from a React effect
// (so the `?` overlay is plain useState in App). Undo/redo/duplicate (⌘Z / ⌘⇧Z /
// ⌘D) are owned by history.ts — listed here display-only so the cheatsheet is
// complete, but not re-dispatched here (avoids double-firing).
//
// Tool shortcuts carry Alt (⌥Q/⌥W/⌥E/⌥R, ⌥F) because the bare letters belong to
// the engine: W/A/S/D walk the avatar, E and F are the primary/secondary interact
// buttons, and Q is the point-at gesture. Alt is bound to nothing there, so the
// tools work in every mode and the avatar keeps walking while you edit.
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import { state, topLevelSelected } from '@scene/state'
import { uiSetTool, uiFrameSelectionOrScene, uiSetCamera, uiClearSelection } from './actions/selection'
import { uiDeleteSelected } from './actions/entities'
import { uiGroupIntoFolder, uiUngroupSelection } from './actions/folders'
import { uiPlay, uiTogglePlay } from './actions/playback'
import { restartScene } from './boot/boot'
import { deleteConfirmSkipped } from './panels/delete-confirm'
import { aiStore, runStudioChord } from './panels/ai-store'
import { fromEditorUi } from './engine/hosted'
import { revealAndRename } from './panels/reveal'
import { ALT, MOD, SHIFT, isMac, isMod, keyCombo } from './lib/keys'

export type Shortcut = {
  combo: string
  label: string
  // present when this module dispatches the key; absent = handled elsewhere
  // (history.ts, or the overlay toggle in the hook) and shown for completeness.
  match?: (e: KeyboardEvent) => boolean
  run?: () => void
}

export type ShortcutGroup = { title: string; items: Shortcut[] }

// Tool keys carry Alt because the bare letters belong to the engine: W/A/S/D walk
// the avatar, E and F are the primary/secondary interact buttons a creator tests
// their own scene with, and Q is the point-at gesture. Alt is bound to nothing in
// the engine, so these can fire in every mode without taking anything away.
// `e.key` is unreliable here — Alt+letter produces an alternate character on many
// layouts (⌥E is "´" on a Mac) — so match the physical key via e.code.
// ⌘/Ctrl+W, +Q and +R belong to the browser (close tab, quit, reload).
const altCode = (code: string) => (e: KeyboardEvent) => e.altKey && !isMod(e) && e.code === code
function chord(letter: string): Pick<Shortcut, 'combo' | 'match'> {
  return { combo: keyCombo(ALT, letter), match: altCode(`Key${letter}`) }
}

// The left dock is App's own state, so a key can only ask for it: App hands its
// opener to useEditorShortcuts and the shortcut dispatches through here.
let openPrefabsTab: (() => void) | null = null

const buildGroups = (): ShortcutGroup[] => [
  {
    title: 'Tools',
    items: [
      { ...chord('Q'), label: 'Select tool', run: () => uiSetTool('select') },
      { ...chord('W'), label: 'Move (translate)', run: () => uiSetTool('translate') },
      { ...chord('E'), label: 'Rotate', run: () => uiSetTool('rotate') },
      { ...chord('R'), label: 'Scale', run: () => uiSetTool('scale') }
    ]
  },
  {
    title: 'Edit',
    items: [
      { combo: keyCombo(MOD, 'Z'), label: 'Undo' },
      { combo: keyCombo(MOD, SHIFT, 'Z'), label: 'Redo' },
      { combo: keyCombo(MOD, 'D'), label: 'Duplicate' },
      {
        // Matched on the physical key: ⌘⇧G must not depend on what ⇧G types.
        combo: keyCombo(MOD, 'G'),
        label: 'Group selection into a folder',
        match: (e) => isMod(e) && !e.shiftKey && !e.altKey && e.code === 'KeyG',
        run: () => void uiGroupIntoFolder()
      },
      {
        combo: keyCombo(MOD, SHIFT, 'G'),
        label: 'Ungroup folder',
        match: (e) => isMod(e) && e.shiftKey && !e.altKey && e.code === 'KeyG',
        run: () => void uiUngroupSelection()
      },
      {
        // F2 is the rename key on Windows/Linux and works on a Mac keyboard too,
        // so it is bound everywhere. ⏎ is the Mac gesture (Finder renames on
        // Return) and is added there — but only from the panels (panelFocused):
        // with the engine focused, Return belongs to the in-world chat.
        combo: isMac ? 'F2 / ⏎' : 'F2',
        label: 'Rename selected entity',
        match: (e) =>
          !isMod(e) &&
          !e.altKey &&
          !e.shiftKey &&
          // Return only renames when it isn't already someone's activation key:
          // the dispatcher preventDefaults on match, so claiming it on a focused
          // button/menu item would break keyboard activation. F2 has no such
          // second job and stays global.
          (e.key === 'F2' || (isMac && e.key === 'Enter' && !onActivatable(e) && panelFocused(e))) &&
          // Return is load-bearing in a confirm dialog and in the Studio; neither
          // should be answered with a rename.
          state.deleteConfirm === null &&
          aiStore.mode !== 'studio',
        run: () => {
          const id = state.activeEntity
          if (id !== null) revealAndRename(id)
        }
      },
      { combo: `${SHIFT} (drag)`, label: 'Invert snap while dragging' },
      { combo: keyCombo(MOD, 'C'), label: 'Copy entity' },
      { combo: keyCombo(MOD, 'V'), label: 'Paste entity' },
      {
        combo: 'Del',
        label: 'Delete selected',
        match: (e) => !isMod(e) && (e.key === 'Delete' || e.key === 'Backspace'),
        run: () => {
          // The key takes the whole entity, which is rarely what someone reaching
          // for it after clicking a component in the inspector meant — so it asks
          // first (App renders the dialog off state.deleteConfirm).
          const ids = topLevelSelected(state.snapshot)
          if (ids.length === 0) return
          if (deleteConfirmSkipped()) void uiDeleteSelected(ids)
          else state.deleteConfirm = ids
        }
      }
    ]
  },
  {
    title: 'Camera',
    items: [
      {
        ...chord('F'),
        label: 'Frame selection (or whole scene)',
        run: uiFrameSelectionOrScene
      },
      {
        combo: '`',
        label: 'Toggle fly camera',
        match: (e) => !isMod(e) && e.key === '`',
        run: () => uiSetCamera(state.camMode === 'free' ? 'off' : 'free')
      },
      // Fly-mode movement is handled by the engine, not this module — display-only
      // so the cheatsheet documents it. WASD only moves while flying (or playing),
      // which is why the bare keys are free for tools while editing.
      { combo: 'W A S D', label: 'Fly move (while fly camera on)' },
      { combo: 'Space / ⇧', label: 'Fly up / down' },
      { combo: 'Scroll', label: 'Fly speed' }
    ]
  },
  {
    title: 'Playback',
    items: [
      {
        combo: 'F5',
        label: 'Play / stop',
        // a held key repeats, and each repeat would flip the scene again
        match: (e) => e.key === 'F5' && !e.shiftKey && !isMod(e) && !e.altKey && !e.repeat,
        // Stop, as the toolbar's: the game starts over, server included. Pause is ⌘P.
        run: () => void (state.frozen ? uiPlay() : restartScene())
      },
      // In the Studio ⌘P is quick-open (AiPanel owns it), so play/pause yields.
      {
        combo: keyCombo(MOD, 'P'),
        label: 'Play / pause',
        match: (e) => isMod(e) && !e.shiftKey && !e.altKey && e.code === 'KeyP' && aiStore.mode !== 'studio',
        run: () => void uiTogglePlay()
      }
    ]
  },
  {
    // Display-only: ⌘P/⌘⇧[/] live in AiPanel (they need the Studio's state),
    // ⌘S/⌘K in the CodeMirror keymap, ⌘W/⌘F re-routed while the Studio is open
    // (see ai-store.runStudioChord).
    title: 'Script Studio',
    items: [
      { combo: keyCombo(MOD, 'P'), label: 'Go to file' },
      { combo: keyCombo(MOD, 'S'), label: 'Save file' },
      { combo: keyCombo(MOD, 'F'), label: 'Find in file' },
      { combo: keyCombo(ALT, 'W'), label: 'Close tab' },
      { combo: `${keyCombo(MOD, SHIFT, '[')} / ${keyCombo(MOD, SHIFT, ']')}`, label: 'Previous / next tab' },
      { combo: keyCombo(MOD, 'K'), label: 'Ask AI about selected code' },
      { combo: 'Esc', label: 'Close the Studio' }
    ]
  },
  {
    title: 'Panels',
    items: [
      {
        // Alt, like the other editor keys: bare P belongs to the engine. Matched
        // on the physical code because ⌥P is "π" on a Mac layout.
        combo: keyCombo(ALT, 'P'),
        label: 'Prefabs — ready-made things to place',
        match: (e) => e.altKey && !isMod(e) && e.code === 'KeyP',
        run: () => openPrefabsTab?.()
      }
    ]
  },
  {
    title: 'General',
    items: [
      // Esc and ? toggle the overlay — handled in the hook (they need React state).
      { combo: 'Esc', label: 'Clear selection / close overlay' },
      { combo: '?', label: 'Show / hide this list' },
      // Handled in Editor.tsx, not here: this hook lives inside <App/>, which
      // unmounts while the chrome is hidden — the key that brings it back must
      // outlive it. Listed for the cheatsheet only.
      { combo: keyCombo(MOD, 'U'), label: 'Hide / show the editor UI' }
    ]
  }
]

// The tool chord as the toolbar's tooltips print it.
export function toolCombo(letter: string): string {
  return chord(letter).combo
}

// Built on first use, not at import.
let groups: ShortcutGroup[] | null = null
export function shortcutGroups(): ShortcutGroup[] {
  groups ??= buildGroups()
  return groups
}

let dispatch: Shortcut[] | null = null
function dispatchable(): Shortcut[] {
  dispatch ??= shortcutGroups()
    .flatMap((g) => g.items)
    .filter((s) => s.match && s.run)
  return dispatch
}

// The viewport shares this document, so a key pressed in it reaches this
// listener directly. Return pressed there belongs to the in-world chat.
function panelFocused(e: KeyboardEvent): boolean {
  return fromEditorUi(e)
}

// ⌘Z/⌘D/⌘C/⌘V are history.ts's and ⌘U is Editor.tsx's.
const MOD_LETTERS = new Set(['z', 'd', 'c', 'v', 'u'])

// A modifier chord the editor answers. These are kept from the engine's
// canvas: Ctrl is a bound key there, so Ctrl+G would also open the host's gallery
// and Ctrl+V would toggle the microphone.
export function isEditorChord(e: KeyboardEvent): boolean {
  if (!isMod(e) && !e.altKey) return false
  return (isMod(e) && MOD_LETTERS.has(e.key.toLowerCase())) || dispatchable().some((s) => s.match!(e))
}

// Answered before the typing check: the code editor has focus when they are pressed.
function runStudioChordKey(e: KeyboardEvent): boolean {
  if (aiStore.mode !== 'studio') return false
  if (altCode('KeyW')(e)) return runStudioChord('close-tab')
  if (isMod(e) && !e.shiftKey && !e.altKey && e.code === 'KeyF') return runStudioChord('find')
  return false
}

// Run the shortcut this event matches, if any; true when one fired.
export function runShortcutFor(e: KeyboardEvent): boolean {
  if (isTyping(e)) return false
  for (const s of dispatchable()) {
    if (s.match!(e)) {
      s.run!()
      return true
    }
  }
  return false
}

// True when the key landed on something that activates on Enter — a button, a
// link, a menu item. composedPath()[0] pierces the shadow root, same as isTyping.
function onActivatable(e: KeyboardEvent): boolean {
  const el = e.composedPath()[0]
  return (
    el instanceof Element &&
    el.closest('button, a[href], select, summary, [role="button"], [role="menuitem"], [role="option"]') !== null
  )
}

export function isTyping(e: KeyboardEvent): boolean {
  const el = e.composedPath()[0] as HTMLElement | undefined
  const tag = el?.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || el?.isContentEditable === true
}

// Install the editor keydown handler. `setOpen` is App's overlay useState setter,
// so the cheatsheet is idiomatic React state — no external store flag.
// `onPrefabs` opens the left dock on the Prefabs tab: App owns that state, and the
// ref keeps the module-level dispatch pointing at the current render's closure.
export function useEditorShortcuts(
  open: boolean,
  setOpen: Dispatch<SetStateAction<boolean>>,
  onPrefabs: () => void
): void {
  const prefabs = useRef(onPrefabs)
  prefabs.current = onPrefabs
  useEffect(() => {
    openPrefabsTab = () => prefabs.current()
    return () => {
      openPrefabsTab = null
    }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (runStudioChordKey(e)) {
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (isTyping(e)) return
      // overlay toggle / dismiss — control keys, always available (even in fly)
      if (e.key === '?') {
        e.preventDefault()
        setOpen((o) => !o)
        return
      }
      if (e.key === 'Escape') {
        // side effect kept OUT of the state updater (it would double-fire under
        // StrictMode/concurrent). Escape closes the overlay if open, else clears
        // the selection (uiClearSelection also syncs the in-viewport gizmo/outline).
        if (open) {
          e.preventDefault()
          setOpen(false)
          return
        }
        // The Studio owns Escape while it's up (AiPanel layers it: modal → confirm
        // → stop turn → back to the chat dock). Clearing the selection here too
        // would wipe the entity context the user curated for it, on the same
        // keypress. The docked chat does NOT claim it: it is always on screen, so
        // it would leave the editor with no way to deselect.
        if (aiStore.mode === 'studio') return
        // The delete confirm owns Escape too: cancelling it must not also throw
        // away the selection the dialog is asking about.
        if (state.deleteConfirm !== null) return
        e.preventDefault()
        uiClearSelection()
        return
      }
      // No mode gating on the tool keys any more: they carry Alt, which the engine
      // binds to nothing, so they can't collide with walking or interacting and
      // fire the same way whether the scene is paused or running.
      for (const s of dispatchable()) {
        if (s.match!(e)) {
          e.preventDefault()
          s.run!()
          return
        }
      }
    }
    window.addEventListener('keydown', onKey, { capture: true })
    return () => window.removeEventListener('keydown', onKey, { capture: true })
  }, [open, setOpen])
}
