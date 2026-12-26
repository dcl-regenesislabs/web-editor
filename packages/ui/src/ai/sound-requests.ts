// The scene_request types that write a sound into the project: addSound copies one of the shared library, and saveSound
// keeps one the assistant's sound model made (make_sounds in packages/service), in a folder of its own.
import { object } from '@dcl-editor/contract'
import { createElement, Fragment } from 'react'
import { createRoot } from 'react-dom/client'
import { ensureContentMapped } from '../assets'
import { Button, Modal } from '../ds'
import { dataLayerListFiles, dataLayerSaveFileBytes } from '../engine/datalayer'
import { EDITOR_UI_HOST_ID, getHost } from '../engine/hosted'
import { entryMode } from '../features/editor/entry-mode'
import { isSoundName, soundInfo, soundProjectPath } from '../sounds'
import { soundBytes } from './library-bytes'

const FOLDER = 'assets/audio/generated'
// a minute of 128 kbps music is under 1 MB
const MAX_BYTES = 2 * 1024 * 1024

const voiceText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length <= max && value.trim().length > 0 && !/[\u202a-\u202e\u2066-\u2069]/u.test(value)

export async function confirmVoices({ voices }: Record<string, unknown>, signal: AbortSignal): Promise<{ approved: boolean }> {
  signal.throwIfAborted()
  if (!Array.isArray(voices) || !voices.length || voices.length > 10) throw Error('confirmVoices needs 1 to 10 voices.')
  const speakers = new Set<string>()
  const roles = voices.map(voice => {
    if (!object(voice) || !voiceText(voice.speaker, 60) || !voiceText(voice.description, 1000) ||
      !voiceText(voice.scriptHint, 500) || !voiceText(voice.reason, 500)) throw Error('Invalid voice design.')
    const key = voice.speaker.trim().replace(/\s+/g, ' ').toLowerCase()
    if (speakers.has(key)) throw Error('Submit one design per speaker.')
    speakers.add(key)
    return createElement('section', { key, className: 'eui-ai-voice-proposal' },
      createElement('div', null, createElement('strong', null, voice.speaker + '  ·  '), voice.description),
      createElement('div', { className: 'reason' }, voice.reason),
      createElement('em', null, '“', voice.scriptHint, '”'))
  })
  const editor = getHost()?.container.querySelector('#' + EDITOR_UI_HOST_ID)?.shadowRoot?.querySelector('.eui-root')
  if (!editor?.isConnected || !entryMode()) return { approved: false }
  const target = editor.appendChild(document.createElement('div'))
  const root = createRoot(target)
  const count = voices.length + (voices.length === 1 ? ' voice' : ' voices')
  return new Promise(resolve => {
    const finish = (approved: boolean) => {
      signal.removeEventListener('abort', cancel)
      root.unmount()
      target.remove()
      resolve({ approved: approved && !signal.aborted && editor.isConnected && entryMode() })
    }
    const cancel = () => finish(false)
    signal.addEventListener('abort', cancel, { once: true })
    root.render(createElement(Modal, {
      title: `Create and save ${count}?`, size: 'lg', onClose: cancel,
      children: createElement(Fragment, null,
        createElement('div', null, 'Sound uses each description and sample to save voices privately in the editor service’s workspace. ' +
          'You can’t delete them from the editor.'),
        roles),
      footer: createElement(Fragment, null,
        createElement(Button, { onClick: cancel }, 'Cancel'),
        createElement(Button, { variant: 'primary', onClick: () => finish(true) }, `Save ${count}`))
    }))
  })
}

const playable = async (path: string): Promise<{ mapped?: false; note?: string }> =>
  await ensureContentMapped(path) ? {} : { mapped: false, note: 'The file is saved; the running scene plays it after the next build.' }

export async function addSound(name: unknown): Promise<{ path: string; durationSeconds: number; loop: boolean; mapped?: false; note?: string }> {
  if (!isSoundName(name)) throw new Error('addSound needs the name of a library sound. findSounds lists them.')
  const path = soundProjectPath(name)
  if (!(await dataLayerListFiles()).includes(path)) await dataLayerSaveFileBytes(path, await soundBytes(name))
  const { durationSeconds, loop } = soundInfo(name)
  return { path, durationSeconds, loop, ...await playable(path) }
}

/** A free path for the name: an earlier take stays, so undo and the code that plays it still find it. */
export function generatedSoundPath(name: string, files: readonly string[]): string {
  const taken = new Set(files.map((file) => file.toLowerCase()))
  for (let take = 1; ; take++) {
    const path = `${FOLDER}/${name}${take === 1 ? '' : `-${take}`}.mp3`
    if (!taken.has(path)) return path
  }
}

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/

/** Where sounds still being made will be saved, so the code that plays them can be written meanwhile. `taken`: the paths
 *  promised to others that are not saved yet. */
export async function soundPaths(request: Record<string, unknown>): Promise<{ paths: string[] }> {
  const { names, taken = [] } = request
  if (!Array.isArray(names) || !names.every((name) => typeof name === 'string' && NAME.test(name) && name.length <= 40) ||
    !Array.isArray(taken) || !taken.every((path) => typeof path === 'string')) throw new Error('soundPaths needs names.')
  const files = [...await dataLayerListFiles(), ...taken]
  const paths: string[] = []
  for (const name of names) paths.push(generatedSoundPath(name, [...files, ...paths]))
  return { paths }
}

const isMp3 = (bytes: Uint8Array): boolean =>
  (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0) || (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33)

// two sounds saved together must not pick the same free path
let saving: Promise<unknown> = Promise.resolve()

export async function saveSound(request: Record<string, unknown>, signal: AbortSignal): Promise<{ path: string; bytes: number; mapped?: false; note?: string }> {
  const { path: wanted, audio } = request
  const name = typeof wanted === 'string' && wanted.startsWith(`${FOLDER}/`) && wanted.endsWith('.mp3') ? wanted.slice(FOLDER.length + 1, -4) : ''
  if (!NAME.test(name) || name.length > 50 ||
    typeof audio !== 'string' || audio.length > Math.ceil(MAX_BYTES / 3) * 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) {
    throw new Error('saveSound needs a path from soundPaths and the sound model\'s mp3.')
  }
  const bytes = Uint8Array.from(atob(audio), (char) => char.charCodeAt(0))
  if (!isMp3(bytes)) throw new Error('saveSound needs an mp3.')
  const write = saving.then(async () => {
    signal.throwIfAborted()
    // a file that took the path meanwhile stays
    const free = generatedSoundPath(name, await dataLayerListFiles())
    await dataLayerSaveFileBytes(free, bytes)
    return free
  })
  saving = write.catch(() => {})
  const path = await write
  return { path, bytes: bytes.length, ...await playable(path) }
}
