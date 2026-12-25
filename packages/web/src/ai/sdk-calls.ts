import { Color3, Color4, Matrix, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'
import ts from 'typescript'
import { localSymbols } from './movement-bindings'

const math = new Map<string, object>(Object.entries({ Color3, Color4, Matrix, Quaternion, Vector2, Vector3 }))

function sdkImport(checker: ts.TypeChecker, node: ts.Expression, source: string) {
  if (!ts.isIdentifier(node)) return
  const decl = checker.getSymbolAtLocation(node)?.declarations?.[0]
  if (!decl || !ts.isImportSpecifier(decl)) return
  const from = decl.parent.parent.parent.moduleSpecifier
  if (ts.isStringLiteral(from) && from.text === source) return (decl.propertyName ?? decl.name).text
}

function isNameRecord(checker: ts.TypeChecker, node: ts.Expression): boolean {
  const ecs = (n: ts.Expression) => sdkImport(checker, n, '@dcl/sdk/ecs')
  if (ts.isIdentifier(node)) {
    const decl = checker.getSymbolAtLocation(node)?.declarations?.[0]
    if (!decl) return false
    if (ts.isBindingElement(decl) && ts.isArrayBindingPattern(decl.parent)) {
      const binding = decl.parent
      const loop = binding.parent.parent.parent
      if (!ts.isForOfStatement(loop) || !ts.isCallExpression(loop.expression)) return false
      const fn = loop.expression.expression
      if (!ts.isPropertyAccessExpression(fn) || fn.name.text !== 'getEntitiesWith' || ecs(fn.expression) !== 'engine') return false
      // The entity id occupies the first tuple slot.
      const component = loop.expression.arguments[binding.elements.indexOf(decl) - 1]
      return !!component && ecs(component) === 'Name'
    }
    if (!ts.isVariableDeclaration(decl) || !decl.initializer || !ts.isIdentifier(decl.name) ||
      !(ts.getCombinedNodeFlags(decl) & ts.NodeFlags.Const)) return false
    node = decl.initializer
  }
  if (!ts.isCallExpression(node) || !ts.isPropertyAccessExpression(node.expression)) return false
  const fn = node.expression
  return ['get', 'getOrNull', 'getMutable', 'getMutableOrNull'].includes(fn.name.text) && ecs(fn.expression) === 'Name'
}

// A build can load without ever calling an input handler or camera update.
export function sdkCallErrors(files: ReadonlyMap<string, Uint8Array>, written: unknown): string[] {
  if (!Array.isArray(written)) return []
  const sources = new Map<string, ts.SourceFile>()
  const decoder = new TextDecoder()
  for (const path of written) {
    if (typeof path !== 'string' || !/^src\/(?!scripts\/runtime\/)[\w./-]+\.tsx?$/.test(path)) continue
    const bytes = files.get(path)
    if (!bytes) continue
    const text = decoder.decode(bytes)
    if (text.includes('@dcl/sdk/math') || (text.includes('@dcl/sdk/ecs') && text.includes('Name')))
      sources.set(path, ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true))
  }
  if (!sources.size) return []
  const checker = localSymbols(sources)
  const errors: string[] = []
  function check(call: ts.CallExpression) {
    const fn = call.expression
    if (!ts.isPropertyAccessExpression(fn) || !ts.isIdentifier(fn.expression) || call.questionDotToken) return
    const api = math.get(sdkImport(checker, fn.expression, '@dcl/sdk/math') ?? '')
    if (!api || fn.name.text in api) return
    const exact = Object.keys(api).find(k => k.toLowerCase() === fn.name.text.toLowerCase())
    const file = call.getSourceFile()
    const { line } = file.getLineAndCharacterOfPosition(fn.name.getStart())
    const issue = exact ? 'use ' + fn.expression.text + '.' + exact + ' instead of ' + fn.getText()
      : fn.getText() + ' is unavailable in @dcl/sdk/math.'
    errors.push(file.fileName + ':' + (line + 1) + ' ' + issue)
  }
  function visit(node: ts.Node): void {
    if (errors.length >= 8) return
    if (ts.isCallExpression(node)) check(node)
    if (ts.isPropertyAccessExpression(node) && node.name.text === 'name' && isNameRecord(checker, node.expression)) {
      const file = node.getSourceFile()
      const { line } = file.getLineAndCharacterOfPosition(node.name.getStart())
      errors.push(file.fileName + ':' + (line + 1) + ' SDK Name stores its label in .value. Use .value or namedEntity from ./runtime/sceneNames.')
    }
    ts.forEachChild(node, visit)
  }
  for (const file of sources.values()) visit(file)
  return errors
}
