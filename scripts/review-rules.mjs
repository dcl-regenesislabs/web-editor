import ts from 'typescript'

function named(node, name) {
  return node && ts.isIdentifier(node) && node.text === name
}

function auditTest(call, report) {
  const callee = call.expression
  if (named(callee, 'it') || named(callee, 'test')) {
    const body = call.arguments[1]?.body
    if (body && ts.isBlock(body) && body.statements.length === 0) {
      report('test-audit', 'Empty test. Exercise the behavior or mark the case as todo.', body, call)
    }
  }

  if (!ts.isPropertyAccessExpression(callee) || !['toBe', 'toEqual', 'toStrictEqual'].includes(callee.name.text)) return
  const expect = callee.expression
  if (!ts.isCallExpression(expect) || !named(expect.expression, 'expect')) return
  const actual = expect.arguments[0]
  const expected = call.arguments[0]
  if (actual && ts.isIdentifier(actual) && named(expected, actual.text)) {
    report('test-audit', 'Self-comparison. Assert an independently expected result.', expected, actual)
  }
}

export function reviewFile(file, source, addedLines) {
  if (!addedLines.size || !/\.[cm]?[jt]sx?$/.test(file)) return []
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest)
  const testFile = /\.(test|spec)\.[cm]?[jt]sx?$/.test(file)
  const findings = []
  const lineAt = position => tree.getLineAndCharacterOfPosition(position).line + 1
  function report(rule, message, ...nodes) {
    for (const node of nodes) {
      const end = lineAt(node.end)
      for (let line = lineAt(node.getStart(tree)); line <= end; line++) {
        if (!addedLines.has(line)) continue
        findings.push({ rule, line, message })
        return
      }
    }
  }

  function compareBranches(left, right) {
    if (left.getText(tree) === right.getText(tree)) {
      report('code-simplifier', 'Identical branches. Check the intended outcome and preserve any condition side effects.', right, left)
    }
  }

  function visit(node) {
    if (testFile && ts.isCallExpression(node)) auditTest(node, report)
    if (ts.isConditionalExpression(node)) compareBranches(node.whenTrue, node.whenFalse)
    if (ts.isIfStatement(node) && node.elseStatement) compareBranches(node.thenStatement, node.elseStatement)
    if (ts.isCatchClause(node) && node.block.statements.length === 1) {
      const error = node.variableDeclaration?.name
      const statement = node.block.statements[0]
      if (error && ts.isIdentifier(error) && ts.isThrowStatement(statement) && named(statement.expression, error.text)) {
        report('code-simplifier', 'Catch only rethrows the original error. Let it propagate directly.', statement, node)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return findings
}
