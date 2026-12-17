import ts from 'typescript'

const axes = ['x', 'y', 'z']
const nested = ['to', 'position', 'destination', 'target']

function reads(handler: ts.ArrowFunction | ts.FunctionExpression) {
  const param = handler.parameters[0]?.name
  if (!param || !ts.isIdentifier(param)) return
  const name = param.text
  const fields = new Set<string>()
  let forwards = false
  function visit(node: ts.Node) {
    if (ts.isIdentifier(node) && node.text === name) {
      const parent = node.parent
      if (ts.isPropertyAccessExpression(parent) && parent.expression === node) fields.add(parent.name.text)
      else if (ts.isElementAccessExpression(parent) && parent.expression === node && ts.isStringLiteral(parent.argumentExpression))
        fields.add(parent.argumentExpression.text)
      else if (ts.isCallExpression(parent) && !ts.isIfStatement(parent.parent) && !ts.isConditionalExpression(parent.parent))
        forwards = true
    }
    ts.forEachChild(node, visit)
  }
  visit(handler.body)
  if (!forwards) return fields
}

export function transferChecks() {
  type Site = { name: string; fields: Set<string>; location: string }
  const sent: Site[] = [], handlers: Site[] = []
  const uncertain = new Set<string>()
  const listeners = new Set<string>()
  let dynamicListener = false
  function inspect(method: string, call: ts.CallExpression, location: string) {
    const [event, data] = call.arguments
    if (method === 'onBroadcast' && event) {
      if (ts.isStringLiteralLike(event)) listeners.add(event.text)
      else dynamicListener = true
    }
    if (!event || !ts.isStringLiteralLike(event) || !data) return
    const name = event.text
    if (method === 'broadcast') {
      if (!ts.isObjectLiteralExpression(data)) return uncertain.add(name)
      const fields = new Set<string>()
      for (const prop of data.properties) {
        if (!prop.name || !(ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name))) return uncertain.add(name)
        fields.add(prop.name.text)
      }
      sent.push({ name, fields, location })
    } else if (ts.isArrowFunction(data) || ts.isFunctionExpression(data)) {
      const fields = reads(data)
      if (fields) handlers.push({ name, fields, location })
    }
  }
  function warnings() {
    const result = []
    if (!dynamicListener) for (const { name, fields, location } of sent) {
      if (listeners.has(name) || !fields.has('pos') || !fields.has('look')) continue
      result.push(location + ' — ' + name + ' sends pos and look without a matching onBroadcast handler. For a return, pair publishTransfer on the server with pendingTransfer on the client. Verify the player actually moves.')
    }
    for (const { name, fields, location } of handlers) {
      const keys = nested.filter(key => fields.has(key))
      if (!keys.length || axes.some(key => fields.has(key)) || uncertain.has(name)) continue
      const sources = sent.filter(s => s.name === name)
      if (!sources.length || sources.some(s => !axes.every(key => s.fields.has(key)) || keys.some(key => s.fields.has(key)))) continue
      result.push(location + ' — Check ' + name + ' movement. This handler reads ' + keys.join(' or ') +
        ' but ' + sources[0].location + ' sends x, y and z directly. Align the payload and verify the player lands and walks away.')
    }
    return result
  }
  return { inspect, warnings }
}
