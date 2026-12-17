import ts from 'typescript'

function property(node: ts.ObjectLiteralExpression, key: string) {
  for (const field of node.properties) {
    if (ts.isShorthandPropertyAssignment(field) && field.name.text === key) return field.name
    if (ts.isPropertyAssignment(field) && ts.isIdentifier(field.name) && field.name.text === key) return field.initializer
  }
}

function targetNames(arg: ts.Expression, file: ts.SourceFile): string[] {
  if (ts.isStringLiteralLike(arg)) return [arg.text]
  if (!ts.isPropertyAccessExpression(arg) || !ts.isIdentifier(arg.expression)) return []
  const loop = ts.findAncestor(arg, ts.isForOfStatement)
  if (!loop || !ts.isForOfStatement(loop) || !ts.isIdentifier(loop.expression) ||
    !ts.isVariableDeclarationList(loop.initializer)) return []
  const item = loop.initializer.declarations[0]?.name
  if (!item || !ts.isIdentifier(item) || item.text !== arg.expression.text) return []
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue
    for (const decl of statement.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || decl.name.text !== loop.expression.text ||
        !decl.initializer || !ts.isArrayLiteralExpression(decl.initializer)) continue
      return decl.initializer.elements.flatMap(row => {
        const value = ts.isObjectLiteralExpression(row) && property(row, arg.name.text)
        return value && ts.isStringLiteralLike(value) ? [value.text] : []
      })
    }
  }
  return []
}

// Resolve local bindings only. Helpers and dynamically created hitboxes still need Play.
export function pointerBindings(file: ts.SourceFile, engines: Set<string>, systems: Set<string>, targets: Set<string>) {
  return (call: ts.CallExpression) => {
    const fn = call.expression
    if (!ts.isPropertyAccessExpression(fn) || fn.name.text !== 'onPointerDown' ||
      !ts.isIdentifier(fn.expression) || !systems.has(fn.expression.text)) return
    const options = call.arguments[0]
    if (!options || !ts.isObjectLiteralExpression(options)) return
    const entity = property(options, 'entity')
    if (!entity || !ts.isIdentifier(entity)) return
    const block = ts.findAncestor(call, node => ts.isBlock(node) || ts.isSourceFile(node))
    if (!block || !(ts.isBlock(block) || ts.isSourceFile(block))) return
    for (const statement of block.statements) {
      if (statement.pos >= call.pos || !ts.isVariableStatement(statement)) continue
      for (const decl of statement.declarationList.declarations) {
        const init = decl.initializer
        if (!ts.isIdentifier(decl.name) || decl.name.text !== entity.text || !init || !ts.isCallExpression(init)) continue
        const lookup = init.expression
        if (!ts.isPropertyAccessExpression(lookup) || !ts.isIdentifier(lookup.expression) ||
          !engines.has(lookup.expression.text) || lookup.name.text !== 'getEntityOrNullByName' || !init.arguments[0]) continue
        for (const name of targetNames(init.arguments[0], file)) targets.add(name)
      }
    }
  }
}
