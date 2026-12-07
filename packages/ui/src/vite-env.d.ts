/// <reference types="vite/client" />
import type { EditorShell } from '@dcl-editor/contract'

declare global {
  interface Window {
    editorShell?: EditorShell
  }
}
