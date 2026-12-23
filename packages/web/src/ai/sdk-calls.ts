import { Color3, Color4, Matrix, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'
import ts from 'typescript'
import { localSymbols } from './movement-bindings'

const math = new Map<string, object>(Object.entries({ Color3, Color4, Matrix, Quaternion, Vector2, Vector3 }))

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
    if (text.includes('@dcl/sdk/math')) sources.set(path, ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true))
  }
  if (!sources.size) return []
  const checker = localSymbols(sources)
  const errors: string[] = []
  function check(call: ts.CallExpression) {
    const fn = call.expression
    if (!ts.isPropertyAccessExpression(fn) || !ts.isIdentifier(fn.expression) || call.questionDotToken) return
    const decl = checker.getSymbolAtLocation(fn.expression)?.declarations?.[0]
    if (!decl || !ts.isImportSpecifier(decl)) return
    const from = decl.parent.parent.parent.moduleSpecifier
    if (!ts.isStringLiteral(from) || from.text !== '@dcl/sdk/math') return
    const api = math.get((decl.propertyName ?? decl.name).text)
    if (!api || fn.name.text in api) return
    const exact = Object.keys(api).find(k => k.toLowerCase() === fn.name.text.toLowerCase())
    if (!exact) return
    const file = call.getSourceFile()
    const { line } = file.getLineAndCharacterOfPosition(fn.name.getStart())
    errors.push(file.fileName + ':' + (line + 1) + ' use ' + fn.expression.text + '.' + exact + ' instead of ' + fn.getText())
  }
  function visit(node: ts.Node): void {
    if (errors.length >= 8) return
    if (ts.isCallExpression(node)) check(node)
    ts.forEachChild(node, visit)
  }
  for (const file of sources.values()) visit(file)
  return errors
}
