import ts from 'typescript'

export function ignoresReply(call: ts.Node, file: ts.SourceFile) {
  if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.parent) || call.parent.name.text !== 'then') return false
  const chain = call.parent.parent
  const handler = ts.isCallExpression(chain) && chain.arguments[0]
  if (!handler || !(ts.isArrowFunction(handler) || ts.isFunctionExpression(handler)) || handler.parameters.length) return false
  const type = call.typeArguments?.[0]
  if (!type) return false
  function canRefuse(shape: ts.TypeLiteralNode | ts.InterfaceDeclaration) {
    return shape.members.some(m => ts.isPropertySignature(m) && ts.isIdentifier(m.name) && m.name.text === 'ok' &&
      m.type?.kind === ts.SyntaxKind.BooleanKeyword)
  }
  if (ts.isTypeLiteralNode(type)) return canRefuse(type)
  if (!ts.isTypeReferenceNode(type) || !ts.isIdentifier(type.typeName)) return false
  const name = type.typeName.text
  return file.statements.some(s =>
    ts.isInterfaceDeclaration(s) && s.name.text === name && canRefuse(s) ||
    ts.isTypeAliasDeclaration(s) && s.name.text === name && ts.isTypeLiteralNode(s.type) && canRefuse(s.type))
}

export function hidesObjective(node: ts.IfStatement) {
  const field = node.expression
  if (!ts.isPropertyAccessExpression(field) || !ts.isIdentifier(field.expression) ||
      !['toast', 'notice'].includes(field.name.text) || !ts.isReturnStatement(node.thenStatement) ||
      !ts.isBlock(node.parent)) return false
  const statements = node.parent.statements
  const next = statements[statements.indexOf(node) + 1]
  if (!next || !ts.isIfStatement(next)) return false
  const state = field.expression.text
  function readsPhase(child: ts.Node): boolean {
    if (ts.isPropertyAccessExpression(child) && ts.isIdentifier(child.expression) &&
      child.expression.text === state && child.name.text === 'phase') return true
    return !!ts.forEachChild(child, readsPhase)
  }
  return readsPhase(next.expression)
}
