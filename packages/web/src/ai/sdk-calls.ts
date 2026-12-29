import { Color3, Color4, Matrix, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'
import { SCENE_DESIGN_PATH } from '@dcl-editor/contract'
import ts from 'typescript'

const math = new Map<string, object>(Object.entries({ Color3, Color4, Matrix, Quaternion, Vector2, Vector3 }))
const entityMethods = new Set(['get', 'getMutable', 'getOrNull', 'getMutableOrNull', 'has', 'create', 'createOrReplace', 'deleteFrom'])

function sdkImport(checker: ts.TypeChecker, node: ts.Expression, source: string) {
  if (!ts.isIdentifier(node)) return
  const decl = checker.getSymbolAtLocation(node)?.declarations?.[0]
  if (!decl || !ts.isImportSpecifier(decl)) return
  const from = decl.parent.parent.parent.moduleSpecifier
  if (ts.isStringLiteral(from) && from.text === source) return (decl.propertyName ?? decl.name).text
}

function booleanTest(node: ts.Expression): boolean {
  const parent = node.parent
  if (ts.isParenthesizedExpression(parent)) return booleanTest(parent)
  if (ts.isPrefixUnaryExpression(parent)) return parent.operator === ts.SyntaxKind.ExclamationToken
  if (ts.isIfStatement(parent) || ts.isWhileStatement(parent) || ts.isDoStatement(parent)) return parent.expression === node
  if (ts.isConditionalExpression(parent) || ts.isForStatement(parent)) return parent.condition === node
  return ts.isBinaryExpression(parent) &&
    (parent.operatorToken.kind === ts.SyntaxKind.BarBarToken || parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) &&
    (parent.left === node || booleanTest(parent))
}

function entityQuery(checker: ts.TypeChecker, loop: ts.Node) {
  if (!ts.isForOfStatement(loop) || !ts.isCallExpression(loop.expression)) return
  const fn = loop.expression.expression
  if (ts.isPropertyAccessExpression(fn) && fn.name.text === 'getEntitiesWith' &&
    sdkImport(checker, fn.expression, '@dcl/sdk/ecs') === 'engine') return loop.expression
}

function isNameRecord(checker: ts.TypeChecker, node: ts.Expression): boolean {
  const ecs = (n: ts.Expression) => sdkImport(checker, n, '@dcl/sdk/ecs')
  if (ts.isIdentifier(node)) {
    const decl = checker.getSymbolAtLocation(node)?.declarations?.[0]
    if (!decl) return false
    if (ts.isBindingElement(decl) && ts.isArrayBindingPattern(decl.parent)) {
      const binding = decl.parent
      const query = entityQuery(checker, binding.parent.parent.parent)
      // The entity id occupies the first tuple slot.
      const component = query?.arguments[binding.elements.indexOf(decl) - 1]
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
export function sdkCallErrors(sources: ts.SourceFile[], checker: ts.TypeChecker): string[] {
  const errors: string[] = []
  function check(call: ts.CallExpression) {
    const fn = call.expression
    if (!ts.isPropertyAccessExpression(fn) || !ts.isIdentifier(fn.expression) || call.questionDotToken) return
    const first = call.arguments[0]
    if (first && ts.isIdentifier(first) && entityMethods.has(fn.name.text) && sdkImport(checker, fn.expression, '@dcl/sdk/ecs')) {
      const decl = checker.getSymbolAtLocation(first)?.valueDeclaration
      if (decl && ts.isVariableDeclaration(decl) && ts.isIdentifier(decl.name) && entityQuery(checker, decl.parent.parent)) {
        const file = call.getSourceFile()
        const { line } = file.getLineAndCharacterOfPosition(first.getStart())
        errors.push(file.fileName + ':' + (line + 1) + ' getEntitiesWith yields tuples. Bind [' + first.text + '] in the loop or use ' + first.text + '[0] as the entity ID.')
      }
    }
    const api = math.get(sdkImport(checker, fn.expression, '@dcl/sdk/math') ?? '')
    if (!api || fn.name.text in api) return
    const exact = Object.keys(api).find(k => k.toLowerCase() === fn.name.text.toLowerCase())
    const file = call.getSourceFile()
    const { line } = file.getLineAndCharacterOfPosition(fn.name.getStart())
    const issue = exact ? 'use ' + fn.expression.text + '.' + exact + ' instead of ' + fn.getText()
      : fn.getText() + ' is unavailable in @dcl/sdk/math.'
    errors.push(file.fileName + ':' + (line + 1) + ' ' + issue)
  }
  function checkDesign(node: ts.PropertyAccessExpression) {
    const source = checker.getTypeAtLocation(node.expression)
    const origin = source.symbol?.declarations?.[0]
    if (!origin || !ts.isObjectLiteralExpression(origin) || origin.getSourceFile().fileName !== SCENE_DESIGN_PATH ||
      node.name.text in Object.prototype || source.getProperty(node.name.text) || source.getStringIndexType()) return
    const file = node.getSourceFile()
    const { line } = file.getLineAndCharacterOfPosition(node.name.getStart())
    const fields = source.getProperties().map(p => p.name)
    errors.push(file.fileName + ':' + (line + 1) + ' ' + node.getText() + ' is missing. Available fields: ' + fields.join(', '))
  }
  const designs = new Set(sources.filter(file => file.text.includes('/sceneDesign')))
  function visit(node: ts.Node): void {
    if (errors.length >= 8) return
    if (ts.isCallExpression(node)) check(node)
    if (ts.isIdentifier(node) && booleanTest(node) &&
      (sdkImport(checker, node, '@dcl/sdk/network') === 'isServer' || sdkImport(checker, node, '@dcl/sdk/platform') === 'isMobile')) {
      const file = node.getSourceFile()
      const { line } = file.getLineAndCharacterOfPosition(node.getStart())
      errors.push(file.fileName + ':' + (line + 1) + ' Call ' + node.text + '(). The function itself is always truthy.')
    }
    if (ts.isPropertyAccessExpression(node) && designs.has(node.getSourceFile())) checkDesign(node)
    if (ts.isPropertyAccessExpression(node) && node.name.text === 'name' && isNameRecord(checker, node.expression)) {
      const file = node.getSourceFile()
      const { line } = file.getLineAndCharacterOfPosition(node.name.getStart())
      errors.push(file.fileName + ':' + (line + 1) + ' SDK Name stores its label in .value. Use .value or namedEntity from ./runtime/sceneNames.')
    }
    ts.forEachChild(node, visit)
  }
  for (const file of sources) visit(file)
  return errors
}
