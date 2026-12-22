// The notices (state.saveStatus) about running and saving the scene that Simple mode words its own way
// (ui: features/editor/simple-notice.ts), so both ends read them from here.
// held on screen until the rebuild ends: a press during it would otherwise look ignored
export const REBUILDING_FOR_PLAY = 'rebuilding the scene before play…'
// what went wrong; most are followed by the error
export const SAVE_FAILED = 'save failed'
export const PLAY_FAILED = 'play failed'
export const RESTART_FAILED = 'restart failed'
export const RESTART_CANCELLED = 'restart cancelled — your latest change could not be saved'
export const RESTARTED_UNPAUSED = 'restarted, but the scene would not pause — press Pause'
export const WOULD_NOT_PAUSE = 'the scene would not pause — press Pause before editing'
export const STALE_EDITOR = '⚠ stale editor scene loaded'
