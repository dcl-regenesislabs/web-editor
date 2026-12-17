import ts from 'typescript'

function eventIs(call: ts.CallExpression, type: string) {
  const event = call.arguments[2]
  return event && ts.isObjectLiteralExpression(event) && event.properties.some(p =>
    ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) &&
    p.name.text === 'type' && ts.isStringLiteralLike(p.initializer) && p.initializer.text === type)
}

function exits(branch: ts.Statement): boolean {
  if (ts.isBlock(branch)) {
    const last = branch.statements.at(-1)
    return !!last && exits(last)
  }
  return ts.isReturnStatement(branch) || ts.isThrowStatement(branch)
}

function retries(statement: ts.Statement, fn: string, result: string): boolean {
  function visit(node: ts.Node): boolean {
    if (ts.isFunctionLike(node) || ts.isConditionalExpression(node) || ts.isBinaryExpression(node) &&
        [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(node.operatorToken.kind)) return false
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === fn && eventIs(node, 'retry')) {
      const state = node.arguments[1]
      return ts.isPropertyAccessExpression(state) && state.name.text === 'state' &&
        ts.isIdentifier(state.expression) && state.expression.text === result
    }
    return !!ts.forEachChild(node, visit)
  }
  return (ts.isExpressionStatement(statement) || ts.isVariableStatement(statement)) && visit(statement)
}

export function claimWarning(call: ts.CallExpression) {
  if (!eventIs(call, 'claim') || !ts.isIdentifier(call.expression)) return
  const time = call.arguments[5]
  if (time && ts.isBinaryExpression(time) && time.operatorToken.kind === ts.SyntaxKind.PlusToken)
    return 'Check the claim clock. Adding work time can grant credit instantly. Wait for the real server clock and check interruption before granting an effect.'
  const result = call.parent
  if (!ts.isVariableDeclaration(result) || !ts.isIdentifier(result.name)) return
  const statement = result.parent.parent
  const body = statement.parent
  if (!ts.isVariableStatement(statement) || !ts.isBlock(body)) return
  for (const next of body.statements.slice(body.statements.indexOf(statement) + 1)) {
    if (exits(next) || ts.isIfStatement(next) && (exits(next.thenStatement) || next.elseStatement && exits(next.elseStatement))) return
    if (retries(next, call.expression.text, result.name.text))
      return 'A rejected claim can reach retry. Store the returned state and return immediately on !' + result.name.text +
        '.accepted before credit, release or retry. For instant handoffs set work to 0. Timed work must finish on a later tick. Test the next pickup without resetting.'
  }
}
