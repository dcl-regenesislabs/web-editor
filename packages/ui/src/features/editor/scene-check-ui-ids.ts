import { parse } from '@babel/parser'
import type { JSXOpeningElement, Node, Program } from '@babel/types'
import { writtenUiFiles } from './scene-check-ui-kit'
import type { SceneCheck, SceneFinding } from './scene-checks'

export const UI_ELEMENT_IDS_CHECK_ID = 'ui-missing-element-ids'

const MEASURED = new Set(['Label', 'Button', 'Input', 'Dropdown', 'UiEntity'])

// Only report a known omission. A prop spread or a separately built transform may already supply the ID.
function missingId(element: JSXOpeningElement, component: string): boolean {
  let measurable = component !== 'UiEntity'
  for (const attr of element.attributes) {
    if (attr.type === 'JSXSpreadAttribute') return false
    const name = attr.name.name
    if (typeof name !== 'string') continue
    if (name === 'uiText' || /^on(Mouse|Input)(Down|Up)$/.test(name)) measurable = true
    if (name !== 'uiTransform') continue
    if (attr.value?.type !== 'JSXExpressionContainer' || attr.value.expression.type !== 'ObjectExpression') return false
    for (const prop of attr.value.expression.properties) {
      if (prop.type !== 'ObjectProperty' || prop.computed) return false
      const key = prop.key.type === 'Identifier' ? prop.key.name : prop.key.type === 'StringLiteral' ? prop.key.value : ''
      if (key === 'elementId') return false
      if (key === 'pointerFilter' && prop.value.type === 'StringLiteral' && prop.value.value === 'block') measurable = true
    }
  }
  return measurable
}

function missingLocations(text: string): string[] {
  if (!text.includes('@dcl/sdk/react-ecs')) return []
  let program: Program
  try {
    program = parse(text, { sourceType: 'module', plugins: ['typescript', 'jsx', 'decorators-legacy'] }).program
  } catch {
    // The compiler reports syntax errors.
    return []
  }
  const imports = new Map<string, string>()
  for (const item of program.body) {
    if (item.type !== 'ImportDeclaration' || item.importKind === 'type' || item.source.value !== '@dcl/sdk/react-ecs') continue
    for (const spec of item.specifiers) {
      if (spec.type !== 'ImportSpecifier' || spec.importKind === 'type' || spec.imported.type !== 'Identifier') continue
      if (MEASURED.has(spec.imported.name)) imports.set(spec.local.name, spec.imported.name)
    }
  }
  if (!imports.size) return []
  const locations: string[] = []
  function visit(node: Node): void {
    if (node.type === 'JSXOpeningElement' && node.name.type === 'JSXIdentifier' && node.loc) {
      const component = imports.get(node.name.name)
      if (component && missingId(node, component)) locations.push(`${node.name.name} L${node.loc.start.line}:${node.loc.start.column + 1}`)
    }
    for (const value of Object.values(node)) {
      if (Array.isArray(value)) {
        for (const child of value) if (child?.type) visit(child)
      } else if (value?.type) visit(value)
    }
  }
  visit(program)
  return locations
}

export const missingUiElementIds: SceneCheck = (context) => {
  const findings: SceneFinding[] = []
  for (const [path, text] of writtenUiFiles(context)) {
    const missing = missingLocations(text)
    if (!missing.length) continue
    findings.push({
      id: UI_ELEMENT_IDS_CHECK_ID,
      level: 'warning',
      title: `${path} needs uiTransform.elementId before Play`,
      detail: `Layout checks cannot measure ${missing.join(', ')}. Use DclText or DclButton with id, or give each raw node its own stable, unique uiTransform.elementId. ` +
        'A parent ID does not cover child labels. For a custom button, name both the press target and its label, e.g. "reset" and "reset-label".'
    })
  }
  return findings
}
