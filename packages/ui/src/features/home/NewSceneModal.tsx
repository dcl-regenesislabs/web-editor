import { useEffect, useState } from 'react'
import type { EditorShell, SceneTemplate } from '@dcl-editor/contract'
import { Button, Modal, TextInput } from '../../ds'

// New-scene modal: a starter and a name.
export function NewSceneModal(props: {
  shell: EditorShell
  onClose: () => void
  onCreated: (dir: string) => void
}): JSX.Element {
  const { shell } = props
  const [templates, setTemplates] = useState<SceneTemplate[]>([])
  const [template, setTemplate] = useState('blank')
  const [name, setName] = useState('My Scene')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    void shell.sceneTemplates?.().then((t) => {
      setTemplates(t)
      if (t[0] !== undefined) setTemplate(t[0].id)
    })
  }, [])
  const create = async (): Promise<void> => {
    if (name.trim() === '') return
    setBusy(true)
    setErr(null)
    try {
      const dir = await shell.createScene?.(name, template)
      if (dir === null || dir === undefined) throw new Error('could not create the scene')
      props.onCreated(dir)
    } catch (e) {
      setErr(String(e))
      setBusy(false)
    }
  }

  return (
    <Modal
      title="New scene"
      size="xl"
      className="eui-home-modal"
      onClose={props.onClose}
      footer={
        <>
          <span style={{ flex: 1 }} />
          <Button
            variant="primary"
            size="md"
            disabled={busy || name.trim() === '' || templates.length === 0}
            onClick={() => void create()}
          >
            {busy ? 'Creating…' : 'Create scene'}
          </Button>
        </>
      }
    >
      <>
        <div className="eui-home-field">
          <label className="eui-home-flabel">Starter</label>
          <div className="eui-tpl-grid">
            {templates.map((t) => (
              <button key={t.id} className={`eui-tpl-card ${t.id === template ? 'on' : ''}`} onClick={() => setTemplate(t.id)}>
                <span className="nm">{t.name}</span>
                <span className="ds">{t.description}</span>
              </button>
            ))}
            {templates.length === 0 && <div className="eui-home-empty">No starters bundled.</div>}
          </div>
        </div>
        <div className="eui-home-field">
          <label className="eui-home-flabel">Name</label>
          <TextInput size="lg" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {err !== null && <div className="eui-script-err">{err}</div>}
      </>
    </Modal>
  )
}
