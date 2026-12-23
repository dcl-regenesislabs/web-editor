// Whose Play it is when the assistant runs into a playing scene, and what its refusals tell it to do about it.
import { entryMode } from '../features/editor/entry-mode'
import { playback } from './playback'

// in Simple mode the play bar told the creator their game stops when the assistant needs the scene (PlayStop.tsx)
export const creatorsGameYields = (): boolean => entryMode() && playback.by === 'creator'

// How a scene left playing gets back to edit mode, for a refusal the assistant reads. Only a playtest it started is
// its own to stop: any other Play is ended by the creator's button. The service offers the web assistant no playtest
// tool, so today only the page automation (`?editorAutomation`) plays as 'assistant': a turn always reads the button.
export const stopPlayAdvice = (): string =>
  playback.by === 'assistant' ? 'Run playtest stop' : `Ask the creator to press ${entryMode() ? 'Edit' : 'Stop'}`
