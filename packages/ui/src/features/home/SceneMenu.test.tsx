import { act, useState } from 'react'
import { describe, expect, it } from 'vitest'
import type { EditorShell, HostState, ProjectInfo } from '@dcl-editor/contract'
import { SceneMenu } from './SceneMenu'
import { ShareSceneModal } from './ShareSceneModal'
import { mount } from '../../test/render'

const PROJECT: ProjectInfo = {
  path: '/tmp/my-scene',
  name: 'my-scene',
  title: 'My scene',
  parcels: 1,
  world: null,
  thumbnail: null
}

const shell: EditorShell = {
  openProject: async () => {},
  getState: () => new Promise<HostState>(() => {}),
  onStackLog: () => {}
}

// the menu and its share dialog, wired the way the scene list wires them
function Menu(props: { shell: EditorShell }): JSX.Element {
  const [sharing, setSharing] = useState(false)
  return (
    <>
      <SceneMenu
        p={PROJECT}
        shell={props.shell}
        onOpen={() => {}}
        onRename={() => {}}
        onSettings={() => {}}
        onShare={() => setSharing(true)}
        onPublish={() => {}}
        after={() => {}}
      />
      {sharing && <ShareSceneModal shell={props.shell} dir={PROJECT.path} title={PROJECT.title} onClose={() => setSharing(false)} />}
    </>
  )
}

describe('sharing a copy from the scene menu', () => {
  const settle = () => act(async () => {
    await Promise.resolve()
  })

  it('offers it only where the shell can share, and turns a link on and off', async () => {
    const plain = mount(<Menu shell={shell} />)
    expect(plain.byText('Share a copy…', '.eui-menu-item')).toBeNull()
    plain.unmount()

    let shared: string | null = null
    const sharing: EditorShell = {
      ...shell,
      projectShareLink: async () => shared,
      setProjectShared: async (_dir, on) => (shared = on ? 'https://decentraland.zone/bevy-web/?editor=copy-t' : null)
    }
    const view = mount(<Menu shell={sharing} />)
    view.click(view.byText('Share a copy…', '.eui-menu-item'))
    await settle()
    view.click(view.byText('Create link', 'button'))
    await settle()
    expect(view.text()).toContain('https://decentraland.zone/bevy-web/?editor=copy-t')
    view.click(view.byText('Stop sharing', 'button'))
    await settle()
    expect(view.byText('Create link', 'button')).not.toBeNull()
    view.unmount()
  })
})
