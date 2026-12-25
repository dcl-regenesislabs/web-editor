import { it, expect } from 'vitest'
import { createPiFactory } from '../packages/service/src/ai/pi.ts'
import { codexRuntime } from './benchmark-codex.mjs'

const model = 'gpt-6-astra'
const relay = { endpoint: 'http://192.168.42.1:8999/responses', ticket: 'b'.repeat(64) }

function reply() {
  const item = { type: 'message', role: 'assistant', id: 'msg-1', status: 'completed',
    content: [{ type: 'output_text', text: 'Ready', annotations: [] }] }
  const response = { id: 'unit', model, status: 'completed', output: [item],
    usage: { input_tokens: 7, output_tokens: 2, total_tokens: 9 } }
  const events = [
    { type: 'response.created', response: { id: 'unit', model } },
    { type: 'response.output_item.added', output_index: 0, item: { ...item, content: [] } },
    { type: 'response.content_part.added', output_index: 0, content_index: 0, part: { type: 'output_text', text: '', annotations: [] } },
    { type: 'response.output_text.delta', output_index: 0, content_index: 0, delta: 'Ready' },
    { type: 'response.output_item.done', output_index: 0, item },
    { type: 'response.completed', response }
  ]
  return new Response(events.map(event => 'data: ' + JSON.stringify(event) + '\n\n').join(''),
    { headers: { 'content-type': 'text/event-stream' } })
}

it('streams a real Pi editor turn through the local Codex relay with only the trial ticket', async () => {
  const calls = []
  const runtime = await codexRuntime(model, relay, async (endpoint, request) => {
    calls.push({ endpoint, request })
    return reply()
  })
  const skills = { catalog: '', read: () => '' }
  const factory = await createPiFactory(runtime, model, undefined, skills, undefined, undefined, { codeReview: { mode: 'off' } })
  const params = { provider: 'codex', model, text: 'Are you ready?' }
  let answer = ''
  const agent = await factory.create(params, async () => { throw new Error('Unexpected browser call') }, event => { answer += event.text })
  try {
    await agent.prompt(params)
    expect(answer).toBe('Ready')
    expect(agent.takeUsage()).toMatchObject({ calls: 1, responseModel: model, tokens: { input: 7, output: 2 } })
    expect(calls).toHaveLength(1)
    const [{ endpoint, request }] = calls
    expect(endpoint).toBe(relay.endpoint)
    expect(request).toMatchObject({ method: 'POST', redirect: 'error', credentials: 'omit' })
    expect(request.headers).toEqual({ authorization: 'Bearer ' + relay.ticket, 'content-type': 'application/json', accept: 'text/event-stream' })
    expect(request.body).not.toContain(relay.ticket)
    const body = JSON.parse(request.body)
    expect(body).toMatchObject({ model, stream: true, store: false, reasoning: { effort: 'medium' } })
    expect(body.input).toContainEqual(expect.objectContaining({ role: 'user' }))
    const tools = body.tools ?? body.input.find(item => item.type === 'additional_tools')?.tools
    expect(tools).toContainEqual(expect.objectContaining({ type: 'function', name: 'scene_request' }))
  } finally {
    agent.dispose()
  }
})
