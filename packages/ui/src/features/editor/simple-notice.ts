import {
  PLAY_FAILED, REBUILDING_FOR_PLAY, RESTARTED_UNPAUSED, RESTART_CANCELLED, RESTART_FAILED, SAVE_FAILED, STALE_EDITOR,
  WOULD_NOT_PAUSE
} from '@scene/notices'

export const isFailure = (notice: string): boolean => /fail|could not|not saved|blocked|⚠/i.test(notice)

export const lostPreview = (notice: string): boolean =>
  notice.startsWith(PLAY_FAILED) && /no scene matching|inspection scene no longer exists/i.test(notice)

const STILL_PLAYING = 'The scene is still playing. Press Edit to try again.'

const PLAIN: ReadonlyArray<[notice: string, plain: string]> = [
  [REBUILDING_FOR_PLAY, 'Getting your scene ready to play…'],
  [PLAY_FAILED, 'Your scene could not start. Press Play to try again.'],
  [SAVE_FAILED, 'Your latest changes are not saved yet. The next change tries again.'],
  [RESTART_CANCELLED, 'Your latest changes could not be saved, so the scene keeps playing. Press Edit to try again.'],
  [RESTARTED_UNPAUSED, STILL_PLAYING],
  [WOULD_NOT_PAUSE, STILL_PLAYING],
  [RESTART_FAILED, 'The scene could not start over. Reload the page and try again.'],
  [STALE_EDITOR, 'The editor has been updated. Reload the page to use the new version.']
]

// What Simple mode shows of a notice written for the whole editor, or null for nothing. The routine ones
// ("saved → assets/scene/main.composite", "restarted", "Placed …") name files and panels, and are on screen already:
// the sync chip, the Edit | Play switch and the chat say them. A failure nobody worded for it is shown as it comes.
export function simpleNotice(notice: string): string | null {
  if (lostPreview(notice)) return 'The preview lost your scene. Wait for changes to save, then reload the page.'
  const plain = PLAIN.find(([start]) => notice.startsWith(start))
  if (plain !== undefined) return plain[1]
  return isFailure(notice) ? notice : null
}
