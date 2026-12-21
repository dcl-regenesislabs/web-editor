// Only the current creator message can authorize a separate runtime. Even a
// matching request still needs a deliberate tool call from the coordinator.
const PREVIEW = /\b(?:(?:mobile|phone|movil|celular) preview|(?:preview|vista previa|vista|previsualizacion) (?:de |del |en |on |as )?(?:un |a |el )?(?:mobile|phone|movil|celular|telefono|celu))\b/
const OPEN = /\b(?:open|show|launch|inspect|use|check|run|test|abri|abrir|abre|abreme|abrime|abras|mostra|mostrar|mostrame|muestra|muestrame|usa|usar|proba|probar|prueba|revisa|ver)\b/
const TEST = /\b(?:test|try|check|preview|inspect|capture|screenshot|show me|proba|probalo|probala|prueba|pruebalo|probar|testea|testear|revisa|revisar|verifica|captura|mostrame|ver como se ve)\b/
const DEVICE = /\b(?:mobile|phone|smartphone|movil|celular|telefono|celu|touch controls|controles tactiles)\b/
const NEGATED = /\b(?:no|not|never|without|avoid|skip|sin|nunca|evita|why|porque|por que|how do i|como puedo)\b|n['’]t\b/

export function mobilePreviewRequested(message: string): boolean {
  const text = message.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  return text.split(/[.!?;\n]/).some(part => {
    if (NEGATED.test(part)) return false
    const preview = part.search(PREVIEW)
    if (preview >= 0) return OPEN.test(part.slice(0, preview))
    if (/\b(?:abri|abrime|open|launch) (?:el )?(?:mobile|movil)\s*$/.test(part)) return true
    const action = TEST.exec(part)
    if (!action) return false
    const target = part.slice(action.index + action[0].length).split(/\b(?:and|then|y|despues)\b|,/)[0]
    return DEVICE.test(target) && !/\b(?:friendly|support|compatible|compatibility|soporte|compatibilidad)\b/.test(target)
  })
}
