import { useEffect, useRef, useState } from 'react'
import { Modal, Shelf, StateBlock, useLoad } from '../../ds'
import { getHost } from '../../engine/hosted'
import { useStore } from '../../core/store'
import { useAuth } from '../account/auth'
import { entryMode } from '../editor/entry-mode'
import { ensureWorlds, refreshWorlds, useWorlds } from '../worlds/worlds-store'
import { resetPublish, usePublish, watchPublish } from './publish-flow'
import { readListingGap, readLocalFootprint } from './publish-preflight'
import { GlobeIcon } from '../worlds/common'
import { PublishFooter } from './PublishFooter'
import { anyAction, publishView } from './publish-view'

export function PublishModal(props: {
  dir: string
  sceneTitle: string
  currentWorld: string | null
  onClose: () => void
  onManageWorld?: (name: string) => void
  /** puts a request in this scene's assistant composer, unsent, where the caller has one: the listing note offers it */
  onAskAssistant?: (request: string) => void
  /** sends a request to this scene's assistant, where the caller has one: a failed publish it can fix offers it */
  onFixWithAssistant?: (request: string) => void
}): JSX.Element {
  const auth = useAuth()
  const { worlds, status, error: worldsError } = useWorlds()
  const job = usePublish()
  const [picked, setPicked] = useState<string | null>(props.currentWorld?.toLowerCase() ?? null)
  const logRef = useRef<HTMLPreElement | null>(null)
  const { data: local } = useLoad(() => readLocalFootprint(props.dir), [props.dir])
  // for Simple mode, which has no checks card to say it
  const simple = useStore(entryMode)
  const { data: listingGap } = useLoad(() => readListingGap(props.dir), [props.dir])
  useEffect(ensureWorlds, [auth.wallet])
  useEffect(watchPublish, [])
  // a NAME bought in another tab shows up when the creator comes back
  const noName = status === 'ready' && worlds.length === 0
  useEffect(() => {
    if (!noName) return
    window.addEventListener('focus', refreshWorlds)
    return () => window.removeEventListener('focus', refreshWorlds)
  }, [noName])
  useEffect(() => {
    if (logRef.current !== null) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [job.logs])

  useEffect(() => {
    if (status === 'ready' && picked !== null && !worlds.some((w) => w.name === picked)) setPicked(null)
  }, [status, worlds, picked])

  const attachLog = (el: HTMLPreElement | null): void => {
    logRef.current = el
    if (el !== null) el.scrollTop = el.scrollHeight
  }

  const close = (): void => {
    resetPublish()
    props.onClose()
  }

  const view = publishView({
    job,
    wallet: auth.wallet,
    exit: () => getHost()?.exit(),
    worlds,
    worldsStatus: status,
    worldsError,
    dir: props.dir,
    sceneTitle: props.sceneTitle,
    picked,
    localBase: local?.base ?? null,
    listingGap: simple ? listingGap ?? null : null,
    attachLog,
    onPick: setPicked,
    onManageWorld: props.onManageWorld,
    onAskAssistant: props.onAskAssistant,
    onFixWithAssistant: simple ? props.onFixWithAssistant : undefined,
    close
  })

  return (
    <Modal
      title={<><GlobeIcon /> Publish to a world</>}
      className="eui-publish-modal"
      onClose={close}
      scrimClose={view.scrimClose}
      closeX
      closeTip={view.closeTip}
      footer={anyAction(view.actions) ? <PublishFooter actions={view.actions} /> : undefined}
    >
      <StateBlock tone={view.tone} icon={view.icon} headline={view.headline} note={view.note} align={view.align}>
        {view.evidence}
        {view.disclosure !== null && (
          <Shelf title={view.disclosure.title} count={view.disclosure.count} defaultOpen={false}>
            {view.disclosure.children}
          </Shelf>
        )}
      </StateBlock>
    </Modal>
  )
}
