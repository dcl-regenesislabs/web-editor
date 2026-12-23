import { useEffect } from 'react'
import { uiShowGizmos } from '../../actions/viewport'
import { useStore } from '../../core/store'
import { entryMode } from './entry-mode'

// entryMode for the page, which also tells the scene: in entry mode the assistant does the placing, and the
// handles and markers for placing by hand would only cover the world.
export function useEntryMode(): boolean {
  const entry = useStore(entryMode)
  useEffect(() => uiShowGizmos(!entry), [entry])
  return entry
}
