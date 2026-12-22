import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { mount } from '../../test/render'
import { AccountBadge } from './account'

vi.mock('./auth', () => ({
  useAuth: () => ({ wallet: '0xaaaabbbbccccdddd', profile: { name: 'Ada', face256: 'https://example.test/face.png' } })
}))

describe('the account picture', () => {
  it('falls back to the person when the profile names a picture that is not there', () => {
    const view = mount(<AccountBadge />)
    const picture = view.find('img.eui-avatar')
    expect(picture).not.toBeNull()
    act(() => { picture?.dispatchEvent(new Event('error')) })
    expect(view.find('img.eui-avatar')).toBeNull()
    expect(view.find('.eui-avatar.fallback svg')).not.toBeNull()
    view.unmount()
  })
})
