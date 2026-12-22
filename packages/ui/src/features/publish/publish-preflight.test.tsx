import { afterEach, expect, it, vi } from 'vitest'
import type { EditorShell, SceneSettings } from '@dcl-editor/contract'
import { readListingGap } from './publish-preflight'

afterEach(() => { delete window.editorShell })

function scene(settings: Partial<SceneSettings> | Error): void {
  const sceneSettings = vi.fn(async () => {
    if (settings instanceof Error) throw settings
    return settings as SceneSettings
  })
  Object.defineProperty(window, 'editorShell', { configurable: true, value: { sceneSettings } as Partial<EditorShell> })
}

it('says what the listing lacks, reading the placeholder title as no name', async () => {
  scene({ title: 'my scene', thumbnailPath: null })
  expect((await readListingGap('/scene'))?.line).toContain('is still called “my scene” and has no thumbnail')
  scene({ title: 'Rooftop Rush', thumbnailPath: 'assets/images/thumbnail-1.jpg' })
  expect(await readListingGap('/scene')).toBeNull()
})

it('says nothing when the scene cannot be read', async () => {
  expect(await readListingGap('/scene')).toBeNull()
  scene(new Error('unreadable'))
  expect(await readListingGap('/scene')).toBeNull()
})
