import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AiEvent, AiProviderInfo } from '@dcl-editor/contract'
import { AiPanel } from './AiPanel'
import { prefillAssistant } from './ai-store'
import { shadowedRuntimeProblem } from '../prefabs/generate'
import { mount, run } from '../test/render'
import { notify } from '@scene/reactive'

const { ensureScriptRuntime } = vi.hoisted(() => ({
  ensureScriptRuntime: vi.fn(async () => ({ vendored: [] as string[], shadowed: [] as string[] }))
}))

vi.mock('../prefabs/generate', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../prefabs/generate')>()
  return { ...actual, ensureScriptRuntime }
})

// Mutate the property, never the window itself — this suite renders into the DOM.
const shellHost = window as unknown as {
  editorShell?: {
    aiSend: () => Promise<void>
    aiReset: () => Promise<void>
    aiStop: () => Promise<void>
    aiProviders: () => Promise<AiProviderInfo[]>
    onAiEvent: (cb: (e: AiEvent) => void) => void
  }
}

let emit: (e: AiEvent) => void = () => {}

beforeEach(() => {
  ensureScriptRuntime.mockClear()
  ensureScriptRuntime.mockResolvedValue({ vendored: [], shadowed: [] })
  shellHost.editorShell = {
    aiSend: async () => {},
    aiReset: async () => {},
    aiStop: async () => {},
    aiProviders: async () => [],
    onAiEvent: (cb) => {
      emit = cb
    }
  }
})

afterEach(() => {
  delete shellHost.editorShell
})

async function turn(): Promise<ReturnType<typeof mount>> {
  const view = mount(<AiPanel shown fill={false} height={300} />)
  await view.settle()
  run(() => emit({ kind: 'started', turnId: 't1' }))
  run(() => emit({ kind: 'done', turnId: 't1', ok: true }))
  await view.settle()
  return view
}

// The assistant edits project files itself. When it changes a script that is
// already attached it writes no composite, so nothing else on this path vendors
// the runtime — and the import the system prompt tells it to write ('./runtime/…')
// would not resolve on the creator's next gesture, which is Play.
describe('AiPanel turn end', () => {
  it('vendors the script runtime when a turn ends', async () => {
    const view = await turn()
    expect(ensureScriptRuntime).toHaveBeenCalledTimes(1)
    view.unmount()
  })

  it('leaves it alone when the turn failed', async () => {
    const view = mount(<AiPanel shown fill={false} height={300} />)
    await view.settle()
    run(() => emit({ kind: 'started', turnId: 't1' }))
    run(() => emit({ kind: 'done', turnId: 't1', ok: false }))
    await view.settle()
    expect(ensureScriptRuntime).not.toHaveBeenCalled()
    view.unmount()
  })

  it("tells the creator when their own file blocks a module, in the Script card's words", async () => {
    ensureScriptRuntime.mockResolvedValue({ vendored: [], shadowed: ['src/scripts/runtime/game.ts'] })
    const view = await turn()
    expect(view.text()).toContain(shadowedRuntimeProblem('src/scripts/runtime/game.ts'))
    view.unmount()
  })
})

describe('AiPanel reply time', () => {
  it('shows how long a reply has run, then how long it took', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    const view = mount(<AiPanel shown fill={false} height={300} />)
    await view.settle()
    run(() => emit({ kind: 'started', turnId: 't1' }))
    expect(view.text()).toContain('· 0 s')
    clock.mockReturnValue(1_700_000_372_000)
    run(() => emit({ kind: 'done', turnId: 't1', ok: true }))
    await view.settle()
    expect(view.text()).toContain('took 6 min 12 s')
    clock.mockRestore()
    view.unmount()
  })
})

describe('AiPanel new chat', () => {
  it.each([false, true])('clears the chat kept for this wallet and project (hosted: %s)', async (hosted) => {
    const save = vi.fn(async (_messages: unknown) => {})
    const stop = vi.fn(async () => {})
    const forget = vi.fn(async () => {})
    const transcript = { owner: 'p1@0xabc', load: async () => [{ role: 'user', text: 'Make a door' }], save }
    Object.assign(shellHost.editorShell ?? {}, { aiTranscript: () => transcript, aiStop: stop, aiForget: hosted ? forget : undefined })
    const view = mount(<AiPanel shown fill={false} height={300} />)
    await view.settle()
    expect(view.text()).toContain('Make a door')

    view.click(view.find('[aria-label="New chat"]'))
    view.click(view.byText('Yes'))
    await view.settle()

    expect(view.text()).not.toContain('Make a door')
    expect(save).toHaveBeenLastCalledWith([])
    expect(forget).toHaveBeenCalledTimes(hosted ? 1 : 0)
    expect(stop).toHaveBeenCalledTimes(hosted ? 0 : 1)
    view.unmount()
  })
})

describe('AiPanel providers', () => {
  it('asks again when the account arrives after the panel mounted', async () => {
    const claude: AiProviderInfo = { id: 'claude', label: 'Claude', available: true, defaultModel: 'default', models: ['default'] }
    let owner: string | null = null
    const aiProviders = vi.fn(async (): Promise<AiProviderInfo[]> =>
      owner === null ? [{ ...claude, available: false, reason: 'Sign in to Decentraland to use the assistant.' }] : [claude])
    const aiTranscript = () => (owner === null ? null : { owner, load: async () => [], save: async () => {} })
    Object.assign(shellHost.editorShell ?? {}, { aiProviders, aiTranscript })
    const view = mount(<AiPanel shown fill={false} height={300} />)
    await view.settle()
    expect(aiProviders).toHaveBeenCalledTimes(1)
    expect(view.text()).toContain('Sign in to Decentraland')

    owner = 'p1@0xabc'
    run(() => notify())
    await view.settle()
    expect(aiProviders).toHaveBeenCalledTimes(2)
    expect(view.text()).not.toContain('Sign in to Decentraland')
    view.unmount()
  })
})

describe('AiPanel account switch', () => {
  it('clears what the last account was writing, and keeps a draft from before signing in', async () => {
    let owner: string | null = null
    Object.assign(shellHost.editorShell ?? {}, { aiTranscript: () => (owner === null ? null : { owner, load: async () => [], save: async () => {} }) })
    const view = mount(<AiPanel shown fill={false} height={300} />)
    const draft = (): string | undefined => (view.find('.eui-ai-input') as HTMLTextAreaElement | null)?.value
    await view.settle()
    run(() => prefillAssistant('a private plan'))
    owner = 'p1@0xabc'
    run(() => notify())
    await view.settle()
    expect(draft()).toBe('a private plan')
    owner = 'p1@0xdef'
    run(() => notify())
    await view.settle()
    expect(draft()).toBe('')
    view.unmount()
  })
})

describe('the empty chat', () => {
  const claude: AiProviderInfo = { id: 'claude', label: 'Claude', available: true, models: [], defaultModel: 'default' }

  it.each([
    { entry: true, title: 'What do you want to build?', ask: 'Describe what you want to build…' },
    { entry: false, title: 'Edit your scripts by chatting', ask: 'Describe what you want it to do…' }
  ])('speaks of the scene in Simple mode and of scripts and selection only in the whole editor (entry: $entry)', async ({ entry, title, ask }) => {
    if (shellHost.editorShell) shellHost.editorShell.aiProviders = async () => [claude]
    const view = mount(<AiPanel shown fill={false} height={300} entry={entry} />)
    await view.settle()
    expect(view.find('.eui-ai-empty-title')?.textContent).toBe(title)
    expect(view.find('.eui-ai-input')?.getAttribute('placeholder')).toBe(ask)
    expect(/entity|script|Whole scene/.test(view.text())).toBe(!entry)
    view.unmount()
  })
})
