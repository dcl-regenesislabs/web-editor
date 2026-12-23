import { useEffect, useState } from 'react'
import type { AiProviderInfo } from '@dcl-editor/contract'
import { Button, Spinner } from '../../ds'
import { IconBot } from '../../icons'
import { DclAlert, DclCheckmark } from '../../dcl-icons'
import { ActivityGroup, groupTools, MUTATION_TOOLS, toolLabel, type ToolUse } from './activity'
import { MarkdownText } from './markdown'
import { BuiltModelCard } from './BuiltModelCard'
import type { BuiltModel } from './built-models'
import { ThumbnailCard } from './ThumbnailCard'
import type { BuiltThumbnail } from './built-thumbnails'
import { clockTime, EXAMPLES, formatDuration, SIMPLE_EXAMPLES } from './chat-helpers'

export type ChatMsg =
  | { role: 'user'; text: string; images?: string[] }
  | { role: 'assistant'; turnId?: string; text: string; tools: ToolUse[]; done: boolean; error?: string; paused?: string; models?: BuiltModel[]; thumbnails?: BuiltThumbnail[]; startedAt?: number; endedAt?: number }
  | { role: 'note'; text: string }

export function AiSetup(props: {
  providers: AiProviderInfo[]
  current?: AiProviderInfo
  anyAvailable: boolean
  onRecheck: () => void
  rechecking: boolean
}): JSX.Element {
  return (
    <div className="eui-ai-setup">
      <div className="eui-ai-empty-icon">
        <IconBot />
      </div>
      <p className="eui-ai-empty-title">{props.anyAvailable ? `${props.current?.label} isn’t ready` : 'Set up the assistant'}</p>
      <p className="eui-ai-empty-sub">
        {props.current?.reason ?? 'The assistant connects through the editor service. Recheck when it is available.'}
      </p>
      <div className="eui-ai-setup-list">
        {props.providers.map((p) => (
          <div key={p.id} className="eui-ai-setup-row">
            <span className="pl">{p.label}</span>
            {p.available ? (
              <span className="ready"><DclCheckmark size="sm" /> Ready</span>
            ) : (
              <span className="cmds">{p.reason ?? 'Unavailable'}</span>
            )}
          </div>
        ))}
      </div>
      <Button variant="secondary" onClick={props.onRecheck} disabled={props.rechecking}>
        {props.rechecking ? 'Looking for it…' : 'Recheck'}
      </Button>
    </div>
  )
}

export function AiEmpty(props: { current?: AiProviderInfo; studio: boolean; simple: boolean; onExample: (text: string) => void }): JSX.Element {
  return (
    <div className="eui-ai-empty">
      <div className="eui-ai-empty-icon">
        <IconBot />
      </div>
      <p className="eui-ai-empty-title">{props.simple ? 'What do you want to build?' : 'Edit your scripts by chatting'}</p>
      <p className="eui-ai-empty-sub">
        {props.simple ? (
          'Describe it and I’ll make it in your scene. Then press Play to try it.'
        ) : (
          <>
            Works with the project open in your browser.
            {props.studio ? ' Select code in the editor and it rides along with your next message.' : ' Select an entity and I’ll scope the code to it.'}
          </>
        )}
      </p>
      {!props.studio && (
        <div className="eui-ai-examples">
          {(props.simple ? SIMPLE_EXAMPLES : EXAMPLES).map((ex) => (
            <button key={ex} className="eui-ai-example" onClick={() => props.onExample(ex)}>
              {ex}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function TurnTime(props: { startedAt: number; endedAt?: number; simple: boolean }): JSX.Element {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (props.endedAt !== undefined) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [props.endedAt])
  const running = props.endedAt === undefined
  const live = running && props.simple
  const elapsed = formatDuration((props.endedAt ?? now) - props.startedAt)
  return (
    <span className={live ? 'eui-ai-time running' : 'eui-ai-time'} title={new Date(props.startedAt).toLocaleString()}>
      {live && <span className="dot" aria-hidden="true" />}
      {clockTime(props.startedAt)} · {running ? elapsed : `took ${elapsed}`}
    </span>
  )
}

export function MessageList(props: {
  messages: ChatMsg[]
  onRetry?: () => void
  onContinue?: () => void
  onShowDetail: (detail: string) => void
  // answers a choice the last reply offers
  onChoose?: (text: string) => void
  simple?: boolean
}): JSX.Element {
  return (
    <>
      {props.messages.map((m, i) =>
        m.role === 'note' ? (
          <div key={i} className="eui-ai-note">{m.text}</div>
        ) : m.role === 'user' ? (
          <div key={i} className="eui-ai-msg user">
            {m.images !== undefined && (
              <span className="eui-ai-msg-imgs">
                {m.images.map((src, j) => (
                  <img key={j} src={src} alt="attached" />
                ))}
              </span>
            )}
            {m.text}
          </div>
        ) : (
          <div key={i} className="eui-ai-msg assistant">
            {m.tools.length > 0 && (
              <div className="eui-ai-tools">
                {groupTools(m.tools).map((g, j, all) => {
                  const inProgress = !m.done && j === all.length - 1
                  return Array.isArray(g) ? (
                    <ActivityGroup key={j} items={g} running={inProgress} />
                  ) : (
                    <span key={j} className={`eui-ai-tool ${MUTATION_TOOLS.has(g.t.tool) ? 'edit' : ''}`}>
                      <span className="ti">{inProgress ? <Spinner size="xs" /> : <DclCheckmark size="sm" />}</span>
                      {toolLabel(g.t, inProgress)}
                      {g.n > 1 && <span className="n">×{g.n}</span>}
                    </span>
                  )
                })}
              </div>
            )}
            {m.models?.map((model) => <BuiltModelCard key={model.path} model={model} />)}
            {m.thumbnails?.map((thumbnail) => <ThumbnailCard key={thumbnail.path} thumbnail={thumbnail} />)}
            {m.text !== '' && (
              <div className="eui-ai-text">
                <MarkdownText text={m.text} onChoose={m.done && i === props.messages.length - 1 ? props.onChoose : undefined} />
              </div>
            )}
            {!m.done && m.text === '' && m.tools.length === 0 && (
              <span className="eui-ai-thinking">
                <Spinner size="sm" /> Thinking…
              </span>
            )}
            {m.paused !== undefined && (
              <div className="eui-ai-paused">
                <span className="msg">Paused — {m.paused}</span>
                {i === props.messages.length - 1 && props.onContinue !== undefined && (
                  <Button variant="secondary" onClick={props.onContinue}>
                    Continue
                  </Button>
                )}
              </div>
            )}
            {m.error !== undefined && (
              <div className="eui-ai-err">
                <DclAlert />
                <span className="msg">{m.error}</span>
                <span className="acts">
                  <Button variant="ghost" onClick={() => props.onShowDetail(m.error ?? '')}>
                    See details
                  </Button>
                  {props.onRetry !== undefined && (
                    <Button variant="secondary" onClick={props.onRetry}>
                      Retry
                    </Button>
                  )}
                </span>
              </div>
            )}
            {m.startedAt !== undefined && <TurnTime startedAt={m.startedAt} endedAt={m.endedAt} simple={props.simple === true} />}
          </div>
        )
      )}
    </>
  )
}
