import ts from 'typescript'

// Bind names within the in-memory project only, without loading SDK declarations or running a script.
export function localSymbols(files: Map<string, ts.SourceFile>) {
  return ts.createProgram([...files.keys()], { noLib: true, types: [], moduleResolution: ts.ModuleResolutionKind.Bundler }, {
    getSourceFile: path => files.get(path),
    getDefaultLibFileName: () => '',
    writeFile: () => {},
    getCurrentDirectory: () => '',
    getCanonicalFileName: path => path,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: path => files.has(path),
    readFile: path => files.get(path)?.text
  }).getTypeChecker()
}

export function movementBindings(files: Map<string, ts.SourceFile>, symbols?: ts.TypeChecker) {
  const paths = new Set<string>()
  const sampled = new Set<string>()
  let assigned = false
  let released = false
  if (![...files.values()].some(file => file.text.includes('AvatarMovement'))) return { paths, sampled, assigned, released }
  const checker = symbols ?? localSymbols(files)
  const writes = new Map<ts.Symbol, ts.Expression[]>()
  const calls: ts.CallExpression[] = []
  const mutations: ts.BinaryExpression[] = []

  function symbol(node: ts.Expression) {
    const found = ts.isShorthandPropertyAssignment(node.parent)
      ? checker.getShorthandAssignmentValueSymbol(node.parent)
      : checker.getSymbolAtLocation(node)
    return found && found.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(found) : found
  }

  function bind(name: ts.Node, value?: ts.Expression) {
    if (!value || !ts.isIdentifier(name)) return
    const key = symbol(name)
    if (!key) return
    const entries = writes.get(key) ?? []
    entries.push(value)
    writes.set(key, entries)
  }

  function localFunction(call: ts.CallExpression) {
    const fn = symbol(call.expression)?.valueDeclaration
    if (fn && (ts.isMethodDeclaration(fn) || ts.isFunctionDeclaration(fn))) return fn
    if (fn && ts.isVariableDeclaration(fn) && fn.initializer && ts.isArrowFunction(fn.initializer)) return fn.initializer
  }

  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node)) bind(node.name, node.initializer)
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      bind(node.left, node.right)
      if (ts.isPropertyAccessExpression(node.left) && node.left.name.text === 'animation') mutations.push(node)
    }
    if (ts.isCallExpression(node)) {
      localFunction(node)?.parameters.forEach((param, i) => bind(param.name, node.arguments[i]))
      if (ts.isPropertyAccessExpression(node.expression) && ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === 'AvatarMovement') calls.push(node)
    }
    ts.forEachChild(node, visit)
  }
  for (const file of files.values()) visit(file)

  function values(expression: ts.Expression) {
    const seen = new Set<ts.Expression>()
    const results: ts.Expression[] = []
    const queue = [expression]
    while (queue.length) {
      const node = queue.pop()!
      if (seen.has(node)) continue
      seen.add(node)
      if (ts.isConditionalExpression(node)) queue.push(node.whenTrue, node.whenFalse)
      else if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)) queue.push(node.expression)
      else if (ts.isIdentifier(node)) {
        const key = symbol(node)
        if (key) for (const value of writes.get(key) ?? []) queue.push(value)
      } else if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
        const property = symbol(ts.isPropertyAccessExpression(node) ? node : node.argumentExpression)?.valueDeclaration
        if (property && ts.isPropertyAssignment(property)) queue.push(property.initializer)
        else if (property && ts.isShorthandPropertyAssignment(property)) queue.push(property.name)
        else results.push(node)
      } else if (ts.isCallExpression(node)) {
        const body = localFunction(node)?.body
        if (!body) results.push(node)
        else if (!ts.isBlock(body)) queue.push(body)
        else for (const statement of body.statements) {
          if (ts.isReturnStatement(statement) && statement.expression) queue.push(statement.expression)
        }
      } else results.push(node)
    }
    return results
  }

  function field(expression: ts.Expression, name: string) {
    const fields: ts.Expression[] = []
    for (const value of values(expression)) {
      if (!ts.isObjectLiteralExpression(value)) continue
      const prop = value.properties.find(p => p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) && p.name.text === name)
      if (prop && ts.isPropertyAssignment(prop)) fields.push(prop.initializer)
      if (prop && ts.isShorthandPropertyAssignment(prop)) fields.push(prop.name)
    }
    return fields
  }

  function strings(expression: ts.Expression) {
    return values(expression).filter(ts.isStringLiteralLike).map(value => value.text)
  }

  function animation(expression: ts.Expression) {
    for (const clip of values(expression)) {
      const seek = field(clip, 'playbackTime').flatMap(t => values(t)).some(v =>
        ts.isPropertyAccessExpression(v) || ts.isElementAccessExpression(v) || ts.isCallExpression(v) || ts.isBinaryExpression(v))
      const record = (path: string) => {
        paths.add(path)
        if (seek) sampled.add(path)
      }
      for (const src of field(clip, 'src')) {
        assigned = true
        for (const value of values(src)) {
          if (ts.isStringLiteralLike(value)) record(value.text)
          if (!ts.isElementAccessExpression(value)) continue
          const entries = strings(value.argumentExpression).flatMap(key => field(value.expression, key))
          for (const path of entries.flatMap(strings)) record(path)
        }
      }
    }
  }

  const mutable = new Set<ts.Expression>()
  for (const call of calls) {
    const [target, data] = call.arguments
    if (!target || !values(target).some(v => ts.isPropertyAccessExpression(v) && v.name.text === 'PlayerEntity' &&
      ts.isIdentifier(v.expression) && v.expression.text === 'engine')) continue
    if (!ts.isPropertyAccessExpression(call.expression)) continue
    const method = call.expression.name.text
    if (method === 'deleteFrom') released = true
    if (method === 'getMutable') mutable.add(call)
    if (data && (method === 'create' || method === 'createOrReplace')) field(data, 'animation').forEach(animation)
  }
  for (const { left, right } of mutations) {
    if (ts.isPropertyAccessExpression(left) && values(left.expression).some(v => mutable.has(v))) animation(right)
  }
  return { paths, sampled, assigned, released }
}
