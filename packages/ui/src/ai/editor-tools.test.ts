// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest'
import { runEditorTool } from './editor-tools'
import { dataLayerListFiles, dataLayerReadFileBytes, dataLayerSaveFileBytes } from '../engine/datalayer'

vi.mock('../engine/datalayer', async (original) => ({
  ...await original<object>(),
  dataLayerListFiles: vi.fn(),
  dataLayerReadFileBytes: vi.fn(),
  dataLayerSaveFileBytes: vi.fn()
}))

it('preserves an existing ignore file when the desktop data layer cannot read it', async () => {
  vi.mocked(dataLayerReadFileBytes).mockRejectedValue(new Error('Read unavailable'))
  vi.mocked(dataLayerListFiles).mockResolvedValue(['.dclignore'])
  const write = runEditorTool('write_file', { path: 'models/src/table.js', revision: null, content: 'root.clear()' }, new AbortController().signal)
  await expect(write).rejects.toThrow('Read unavailable')
  expect(dataLayerSaveFileBytes).not.toHaveBeenCalled()
})
