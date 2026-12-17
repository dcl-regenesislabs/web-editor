import { parse } from '@babel/parser'
import babelTraverse, { type NodePath } from '@babel/traverse'
import type { CallExpression, Expression } from '@babel/types'
import type { PartialMessage } from 'esbuild-wasm'

type Methods = Record<string, string[]>

// The browser bundle can expose Babel's CommonJS default through a namespace.
function unwrapTraverse(value: typeof babelTraverse | { default: typeof babelTraverse }): typeof babelTraverse {
  return typeof value === 'function' ? value : value.default
}
const traverse = unwrapTraverse(babelTraverse)

function componentOf(path: NodePath<CallExpression>, object: Expression | { type: 'Super' }): string | undefined {
  function imported(local: string) {
    const binding = path.scope.getBinding(local)?.path
    const declaration = binding?.parentPath
    if (declaration?.isImportDeclaration() && ['@dcl/sdk/ecs', '@dcl/ecs'].includes(declaration.node.source.value)) return binding
  }
  if (object.type === 'Identifier') {
    const binding = imported(object.name)
    if (binding?.isImportSpecifier() && binding.node.imported.type === 'Identifier') return binding.node.imported.name
  }
  if (object.type === 'MemberExpression' && !object.computed && object.object.type === 'Identifier'
      && object.property.type === 'Identifier' && imported(object.object.name)?.isImportNamespaceSpecifier()) return object.property.name
}

export function sdkCallErrors(source: string, file: string, methods: Methods, sdkJsx: boolean): PartialMessage[] {
  if (!sdkJsx && !source.includes('@dcl/sdk/ecs') && !source.includes('@dcl/ecs')) return []
  let ast: ReturnType<typeof parse>
  try {
    ast = parse(source, { sourceType: 'module', plugins: ['typescript', 'decorators-legacy', ...(file.endsWith('.tsx') ? ['jsx' as const] : [])] })
  } catch { return [] } // esbuild owns syntax diagnostics
  const errors: PartialMessage[] = []
  let checkFactory = sdkJsx && !ast.comments?.some(comment => /@jsx(?:Runtime|ImportSource)?\s/.test(comment.value))
  function checkJsx(path: NodePath) {
    if (!checkFactory) return
    const binding = path.scope.getBinding('ReactEcs')?.path
    const declaration = binding?.parentPath
    if (binding && !(declaration?.isImportDeclaration() && declaration.node.importKind === 'type') &&
        !(binding.isImportSpecifier() && binding.node.importKind === 'type')) return
    checkFactory = false
    const start = path.node.loc?.start
    errors.push({ text: "JSX needs a runtime binding in this file. Add import ReactEcs from '@dcl/sdk/react-ecs'",
      location: start && { file, line: start.line, column: start.column, length: 1 } })
  }
  traverse(ast, { JSXElement: checkJsx, JSXFragment: checkJsx, CallExpression(path) {
    const callee = path.node.callee
    if (callee.type !== 'MemberExpression' || callee.computed || callee.property.type !== 'Identifier') return
    const name = componentOf(path, callee.object)
    if (!name || !Object.prototype.hasOwnProperty.call(methods, name)) return
    const known = methods[name]
    const method = callee.property.name
    if (known.includes(method) || method in Object.prototype) return
    const prefix = /^[a-z]+/.exec(method)?.[0]
    const similar = prefix ? known.filter(key => key.startsWith(prefix)) : []
    const suggestion = similar.length ? ` Available: ${similar.join(', ')}.` : ''
    const start = callee.property.loc?.start
    errors.push({ text: `${name}.${method} is not a method in this scene's SDK.${suggestion}`,
      location: start && { file, line: start.line, column: start.column, length: method.length } })
  } })
  return errors
}
